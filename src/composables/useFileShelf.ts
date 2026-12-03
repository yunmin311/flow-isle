import { computed, readonly, ref } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { emit, listen } from '@tauri-apps/api/event'
import { BaseDirectory, mkdir, readTextFile, writeTextFile } from '@tauri-apps/plugin-fs'

export interface StashedFileMeta {
  path: string
  name: string
  ext: string
  size: number
  is_dir: boolean
  exists: boolean
}

export interface StashedFileItem {
  id: string
  path: string
  name: string
  ext: string
  size: number
  isDir: boolean
  exists: boolean
  time: number
  pinned: boolean
}

const DIR = 'focus-island'
const FILE = `${DIR}/file-shelf.json`
const FS_OPTS = { baseDir: BaseDirectory.AppData }
const MAX_UNPINNED = 50

const records = ref<StashedFileItem[]>([])
const error = ref('')
let ready: Promise<void> | undefined
let queue = Promise.resolve()
let listenersInstalled = false

function serial<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task)
  queue = result.then(() => {}, () => {})
  return result
}

function normalizePathKey(path: string): string {
  return path.trim().replace(/[\\/]+$/, '').toLowerCase()
}

function makeFileId(path: string): string {
  const key = normalizePathKey(path)
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193)
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b)
  }
  return `file-${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`
}

function normalizeList(items: StashedFileItem[]): StashedFileItem[] {
  const pinned = items.filter(i => i.pinned).sort((a, b) => b.time - a.time)
  const unpinned = items.filter(i => !i.pinned).sort((a, b) => b.time - a.time)
  return [...pinned, ...unpinned.slice(0, MAX_UNPINNED)]
}

export interface IslandFilePreview {
  id: string
  name: string
  ext: string
  isDir: boolean
  size: number
}

function broadcastCount() {
  const latest = records.value[0]
  const recentFiles: IslandFilePreview[] = records.value.slice(0, 4).map(r => ({
    id: r.id,
    name: r.name,
    ext: r.ext,
    isDir: r.isDir,
    size: r.size,
  }))
  emit('file-shelf-update', {
    count: records.value.length,
    latestName: latest?.name ?? null,
    latestPath: latest?.path ?? null,
    recentFiles,
  }).catch(() => {})
}

async function persist(items = records.value) {
  await mkdir(DIR, { ...FS_OPTS, recursive: true })
  await writeTextFile(FILE, JSON.stringify({ records: items }), FS_OPTS)
  broadcastCount()
}

async function load() {
  try {
    const parsed = JSON.parse(await readTextFile(FILE, FS_OPTS))
    const rawList = Array.isArray(parsed.records) ? parsed.records : []
    const clean: StashedFileItem[] = rawList
      .filter((r: Partial<StashedFileItem>) => typeof r?.path === 'string' && r.path.trim().length > 0)
      .map((r: Partial<StashedFileItem>) => ({
        id: typeof r.id === 'string' && r.id ? r.id : makeFileId(r.path!),
        path: r.path!.trim(),
        name: typeof r.name === 'string' && r.name ? r.name : r.path!.split(/[\\/]/).pop() || r.path!,
        ext: typeof r.ext === 'string' ? r.ext : '',
        size: typeof r.size === 'number' && Number.isFinite(r.size) ? r.size : 0,
        isDir: Boolean(r.isDir),
        exists: r.exists !== false,
        time: typeof r.time === 'number' && Number.isFinite(r.time) ? r.time : Date.now(),
        pinned: Boolean(r.pinned),
      }))
    records.value = normalizeList(clean)
  } catch {
    records.value = []
  }
  broadcastCount()
}

export function formatFileSize(bytes: number, isDir = false): string {
  if (isDir) return '文件夹'
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export function fileBadgeLabel(ext: string, isDir = false): string {
  if (isDir) return 'DIR'
  const clean = ext.replace(/^\./, '').toUpperCase()
  return clean ? clean.slice(0, 4) : 'FILE'
}

export async function addFilePaths(paths: string[]): Promise<StashedFileItem[]> {
  const uniquePaths = Array.from(new Set(paths.map(p => p.trim()).filter(Boolean)))
  if (uniquePaths.length === 0) return []
  return serial(async () => {
    error.value = ''
    let metas: StashedFileMeta[] = []
    try {
      metas = await invoke<StashedFileMeta[]>('inspect_file_paths', { paths: uniquePaths })
    } catch {
      metas = uniquePaths.map(path => {
        const name = path.split(/[\\/]/).pop() || path
        const dot = name.lastIndexOf('.')
        return {
          path,
          name,
          ext: dot > 0 ? name.slice(dot + 1).toLowerCase() : '',
          size: 0,
          is_dir: false,
          exists: true,
        }
      })
    }
    const now = Date.now()
    let next = [...records.value]
    const added: StashedFileItem[] = []
    for (const meta of metas) {
      const key = normalizePathKey(meta.path)
      const existing = next.find(item => normalizePathKey(item.path) === key)
      const entry: StashedFileItem = {
        id: existing?.id ?? makeFileId(meta.path),
        path: meta.path,
        name: meta.name,
        ext: meta.ext,
        size: meta.size,
        isDir: meta.is_dir,
        exists: meta.exists,
        time: now,
        pinned: existing?.pinned ?? false,
      }
      next = [entry, ...next.filter(item => normalizePathKey(item.path) !== key)]
      added.push(entry)
    }
    records.value = normalizeList(next)
    await persist(records.value)
    return added
  })
}

async function refreshExistence() {
  if (records.value.length === 0) return
  await serial(async () => {
    try {
      const metas = await invoke<StashedFileMeta[]>('inspect_file_paths', {
        paths: records.value.map(r => r.path),
      })
      const byKey = new Map(metas.map(m => [normalizePathKey(m.path), m]))
      let changed = false
      const updated = records.value.map(item => {
        const meta = byKey.get(normalizePathKey(item.path))
        if (!meta) return item
        if (item.exists !== meta.exists || item.size !== meta.size || item.isDir !== meta.is_dir) {
          changed = true
          return { ...item, exists: meta.exists, size: meta.size, isDir: meta.is_dir }
        }
        return item
      })
      if (changed) {
        records.value = updated
        await persist(updated)
      }
    } catch {
      // ignore outside Tauri
    }
  })
}

async function copyFile(id: string): Promise<boolean> {
  const item = records.value.find(r => r.id === id)
  if (!item) return false
  error.value = ''
  try {
    await invoke<number>('copy_files_to_clipboard', { paths: [item.path] })
    return true
  } catch (e) {
    error.value = typeof e === 'string' ? e : '复制文件失败，请检查文件是否仍存在'
    void refreshExistence()
    return false
  }
}

async function copyFilePath(id: string): Promise<boolean> {
  const item = records.value.find(r => r.id === id)
  if (!item) return false
  error.value = ''
  try {
    await invoke<number>('copy_clipboard_text', { text: item.path })
    return true
  } catch {
    error.value = '复制路径失败'
    return false
  }
}

async function openFile(id: string): Promise<boolean> {
  const item = records.value.find(r => r.id === id)
  if (!item) return false
  error.value = ''
  try {
    await invoke('open_stashed_file', { path: item.path })
    return true
  } catch (e) {
    error.value = typeof e === 'string' ? e : '无法打开该文件'
    void refreshExistence()
    return false
  }
}

async function revealFile(id: string): Promise<boolean> {
  const item = records.value.find(r => r.id === id)
  if (!item) return false
  error.value = ''
  try {
    await invoke('reveal_file_in_explorer', { path: item.path })
    return true
  } catch (e) {
    error.value = typeof e === 'string' ? e : '无法定位该文件'
    void refreshExistence()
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

export function startFileShelf() {
  ready ??= (async () => {
    await load()
    if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return
    if (listenersInstalled) return
    listenersInstalled = true

    listen<{ paths?: string[] }>('stash-dropped-files', ({ payload }) => {
      if (Array.isArray(payload?.paths) && payload.paths.length > 0) {
        void addFilePaths(payload.paths)
      }
    }).catch(() => {})

    listen('file-shelf-request', () => {
      broadcastCount()
    }).catch(() => {})

    listen('island-copy-latest-file', async () => {
      const latest = records.value[0]
      if (!latest) return
      const ok = await copyFile(latest.id)
      emit('island-file-copied', { ok, id: latest.id, name: latest.name }).catch(() => {})
    }).catch(() => {})

    listen<{ id?: string }>('island-copy-file', async ({ payload }) => {
      const target = payload?.id
        ? records.value.find(r => r.id === payload.id)
        : records.value[0]
      if (!target) return
      const ok = await copyFile(target.id)
      emit('island-file-copied', { ok, id: target.id, name: target.name }).catch(() => {})
    }).catch(() => {})

    listen<{ id?: string }>('island-open-file', async ({ payload }) => {
      if (!payload?.id) return
      await openFile(payload.id)
    }).catch(() => {})

    listen<{ id?: string }>('island-reveal-file', async ({ payload }) => {
      if (!payload?.id) return
      await revealFile(payload.id)
    }).catch(() => {})
  })()
  return ready
}

const pinnedCount = computed(() => records.value.filter(r => r.pinned).length)

export function useFileShelf() {
  void startFileShelf()
  return {
    records: readonly(records),
    pinnedCount,
    error: readonly(error),
    addFilePaths,
    refreshExistence,
    copyFile,
    copyFilePath,
    openFile,
    revealFile,
    togglePin,
    removeItem,
    clearUnpinned,
    formatFileSize,
    fileBadgeLabel,
  }
}
