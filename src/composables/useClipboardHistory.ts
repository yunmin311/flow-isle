import { computed, readonly, ref } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { emit, listen } from '@tauri-apps/api/event'
import { readText, writeText } from '@tauri-apps/plugin-clipboard-manager'
import { BaseDirectory, mkdir, readTextFile, writeTextFile } from '@tauri-apps/plugin-fs'

export type ClipboardItemKind = 'text' | 'link' | 'code'

export interface IslandClipPreview {
  id: string
  text: string
  kind: ClipboardItemKind
}

export interface ClipboardItem {
  id: string
  text: string
  kind: ClipboardItemKind
  time: number
  pinned: boolean
  charCount: number
}

interface ClipboardWatchState {
  sequence: number
  has_image: boolean
  has_text?: boolean
}

const DIR = 'focus-island'
const FILE = `${DIR}/clipboard-history.json`
const FS_OPTS = { baseDir: BaseDirectory.AppData }
const MAX_UNPINNED = 40
const MAX_CHARS = 200_000
const TTL_MS = 7 * 86_400_000

const records = ref<ClipboardItem[]>([])
const enabled = ref(true)
const error = ref('')
let ready: Promise<void> | undefined
let queue = Promise.resolve()
let unlisten: (() => void) | undefined
let selfWrittenSequence: number | undefined
let selfWrittenText: string | undefined

function serial<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task)
  queue = result.then(() => {}, () => {})
  return result
}

export function classifyClipboardText(raw: string): ClipboardItemKind {
  const trimmed = raw.trim()
  if (/^https?:\/\/\S+$/i.test(trimmed) && !trimmed.includes('\n')) {
    return 'link'
  }
  const hasNewline = trimmed.includes('\n')
  if (
    /^(git|npm|pnpm|yarn|cargo|docker|kubectl|curl|ssh|python3?|node|cd|ls|rg|grep)\s+\S/.test(trimmed)
    || (hasNewline && /(?:=>|function\s+\w+|const\s+\w+\s*=|import\s+.+from|export\s+(?:default|function|const)|^\s*(?:def|fn|pub\s+fn|class|SELECT|CREATE|ALTER)\s+)/m.test(trimmed))
    || (hasNewline && (trimmed.includes('{') && trimmed.includes('}') && trimmed.includes(';')))
  ) {
    return 'code'
  }
  return 'text'
}

function makeId(text: string): string {
  // Fast deterministic FNV-1a 64-bit-ish hash + length for lightweight dedup/keying
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193)
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b)
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}-${text.length}`
}

function normalizeList(items: ClipboardItem[]): ClipboardItem[] {
  const now = Date.now()
  const pinned: ClipboardItem[] = []
  const unpinned: ClipboardItem[] = []
  for (const item of items) {
    if (item.pinned) {
      pinned.push(item)
    } else if (now - item.time <= TTL_MS) {
      unpinned.push(item)
    }
  }
  pinned.sort((a, b) => b.time - a.time)
  unpinned.sort((a, b) => b.time - a.time)
  return [...pinned, ...unpinned.slice(0, MAX_UNPINNED)]
}

function broadcastClipboardPreview(items = records.value) {
  const recentClips: IslandClipPreview[] = items.slice(0, 8).map(r => ({
    id: r.id,
    text: r.text.replace(/\s+/g, ' ').trim().slice(0, 96),
    kind: r.kind,
  }))
  emit('clipboard-preview-update', {
    count: items.length,
    recentClips,
  }).catch(() => {})
}

async function persist(items = records.value, active = enabled.value) {
  await mkdir(DIR, { ...FS_OPTS, recursive: true })
  await writeTextFile(FILE, JSON.stringify({ enabled: active, records: items }), FS_OPTS)
  broadcastClipboardPreview(items)
}

async function load() {
  try {
    const parsed = JSON.parse(await readTextFile(FILE, FS_OPTS))
    enabled.value = parsed.enabled !== false
    const rawList = Array.isArray(parsed.records) ? parsed.records : []
    const clean: ClipboardItem[] = rawList
      .filter((r: Partial<ClipboardItem>) =>
        typeof r?.id === 'string'
        && typeof r?.text === 'string'
        && r.text.trim().length > 0
        && Number.isFinite(r.time),
      )
      .map((r: Partial<ClipboardItem>) => ({
        id: r.id!,
        text: r.text!,
        kind: r.kind === 'link' || r.kind === 'code' ? r.kind : classifyClipboardText(r.text!),
        time: r.time!,
        pinned: Boolean(r.pinned),
        charCount: typeof r.charCount === 'number' ? r.charCount : r.text!.length,
      }))
    records.value = normalizeList(clean)
  } catch {
    // First launch has no clipboard history yet.
  }
  broadcastClipboardPreview(records.value)
}

async function captureText(state: ClipboardWatchState) {
  if (!enabled.value) return
  if (state.sequence === selfWrittenSequence) return
  if (state.has_image || state.has_text === false) return

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const text = await readText()
      if (!enabled.value) return
      if (!text || !text.trim()) return
      if (text.length > MAX_CHARS) {
        error.value = '文本超过 200 KB，未收入剪贴板历史'
        return
      }
      if (selfWrittenText !== undefined && text === selfWrittenText) {
        selfWrittenText = undefined
        return
      }

      const existing = records.value.find(item => item.text === text)
      const now = Date.now()
      let next: ClipboardItem[]
      if (existing) {
        const updated: ClipboardItem = {
          ...existing,
          time: now,
          kind: classifyClipboardText(text),
        }
        next = normalizeList([updated, ...records.value.filter(item => item.id !== existing.id)])
      } else {
        const item: ClipboardItem = {
          id: makeId(text),
          text,
          kind: classifyClipboardText(text),
          time: now,
          pinned: false,
          charCount: text.length,
        }
        next = normalizeList([item, ...records.value.filter(r => r.id !== item.id)])
      }
      records.value = next
      error.value = ''
      await persist(next)
      return
    } catch {
      if (attempt === 0) {
        await new Promise(resolve => setTimeout(resolve, 140))
      }
    }
  }
}

export function startClipboardHistory() {
  ready ??= (async () => {
    await load()
    if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return
    unlisten = await listen<ClipboardWatchState>('clipboard-image-changed', ({ payload }) => {
      if (enabled.value && payload) {
        void serial(() => captureText(payload))
      }
    })
    await invoke('start_clipboard_watch').catch(() => {})
    listen('clipboard-preview-request', () => {
      broadcastClipboardPreview(records.value)
    }).catch(() => {})
    listen<{ id?: string }>('island-copy-clip', async ({ payload }) => {
      if (!payload?.id) return
      const ok = await copyItem(payload.id)
      emit('island-clip-copied', { ok, id: payload.id }).catch(() => {})
    }).catch(() => {})
  })().catch(() => {
    unlisten?.()
  })
  return ready
}

async function setEnabled(value: boolean) {
  error.value = ''
  const prev = enabled.value
  enabled.value = value
  try {
    await serial(() => persist(records.value, value))
  } catch {
    enabled.value = prev
    error.value = '保存开关失败'
  }
}

async function copyItem(id: string): Promise<boolean> {
  const item = records.value.find(r => r.id === id)
  if (!item) return false
  error.value = ''
  try {
    await serial(async () => {
      selfWrittenText = item.text
      try {
        selfWrittenSequence = await invoke<number>('copy_clipboard_text', { text: item.text })
      } catch {
        await writeText(item.text)
      }
    })
    return true
  } catch {
    selfWrittenText = undefined
    error.value = '写入剪贴板失败，请重试'
    return false
  }
}

async function togglePin(id: string) {
  error.value = ''
  await serial(async () => {
    const next = normalizeList(
      records.value.map(item => (item.id === id ? { ...item, pinned: !item.pinned } : item)),
    )
    records.value = next
    await persist(next)
  })
}

async function removeItem(id: string) {
  error.value = ''
  await serial(async () => {
    const next = records.value.filter(item => item.id !== id)
    records.value = next
    await persist(next)
  })
}

async function clearUnpinned() {
  error.value = ''
  await serial(async () => {
    const next = records.value.filter(item => item.pinned)
    records.value = next
    await persist(next)
  })
}

async function clearAll() {
  error.value = ''
  await serial(async () => {
    records.value = []
    await persist([])
  })
}

const pinnedCount = computed(() => records.value.filter(item => item.pinned).length)

export function useClipboardHistory() {
  void startClipboardHistory()
  return {
    records: readonly(records),
    pinnedCount,
    enabled: readonly(enabled),
    error: readonly(error),
    setEnabled,
    copyItem,
    togglePin,
    removeItem,
    clearUnpinned,
    clearAll,
  }
}
