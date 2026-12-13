<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { useClipboardHistory, type ClipboardItem, type ClipboardItemKind } from '../composables/useClipboardHistory'
import { useScreenshots } from '../composables/useScreenshots'
import { useFileShelf, type StashedFileItem } from '../composables/useFileShelf'
import { formatNotifTime } from '../composables/useNotifications'
import { useTasks } from '../composables/useTasks'
import { useMemos } from '../composables/useMemos'
import BackButton from './BackButton.vue'
import ScreenshotShelf from './ScreenshotShelf.vue'
import { triggerPixelBurstFromEvent, triggerPixelDissolveAtElement } from '../utils/pixelSpark'

const props = defineProps<{
  searchQuery?: string
  initialTab?: 'text' | 'images' | 'files'
}>()

const emit = defineEmits<{
  back: []
}>()

const {
  records,
  pinnedCount,
  enabled,
  error,
  setEnabled,
  copyItem,
  togglePin,
  removeItem,
  clearUnpinned,
} = useClipboardHistory()
const { records: screenshotRecords } = useScreenshots()
const {
  records: fileRecords,
  pinnedCount: filePinnedCount,
  error: fileError,
  addFilePaths,
  refreshExistence,
  copyFile,
  copyFilePath,
  openFile,
  revealFile,
  togglePin: toggleFilePin,
  removeItem: removeFileItem,
  clearUnpinned: clearUnpinnedFiles,
  formatFileSize,
  fileBadgeLabel,
} = useFileShelf()
const { addTask } = useTasks()
const { addMemo, updateMemo } = useMemos()

const activeTab = ref<'text' | 'images' | 'files'>(props.initialTab ?? 'text')
watch(() => props.initialTab, (tab) => {
  if (tab === 'text' || tab === 'images' || tab === 'files') activeTab.value = tab
})
watch(activeTab, (tab) => {
  if (tab === 'files') void refreshExistence()
})
const activeTabIndex = computed(() => (activeTab.value === 'images' ? 1 : activeTab.value === 'files' ? 2 : 0))
const activeFilter = ref<'all' | 'pinned' | ClipboardItemKind>('all')
const copiedId = ref<string | null>(null)
const copiedFileId = ref<string | null>(null)
const expandedIds = ref<Set<string>>(new Set())
const fileDropHover = ref(false)
const confirmingClearFiles = ref(false)
const status = ref('')
const confirmingClear = ref(false)
let statusTimer: number | null = null
let copiedTimer: number | null = null
let unlistenPanelDrag: (() => void) | null = null

onMounted(() => {
  if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return
  getCurrentWebview()
    .onDragDropEvent((event) => {
      const payload = event.payload
      if (payload.type === 'enter' || payload.type === 'over') {
        fileDropHover.value = true
      } else if (payload.type === 'drop') {
        fileDropHover.value = false
        if (payload.paths?.length) {
          void addFilePaths(payload.paths).then((added) => {
            if (added.length > 0) {
              activeTab.value = 'files'
              setStatus(`已暂存 ${added.length} 个文件`)
            }
          })
        }
      } else {
        fileDropHover.value = false
      }
    })
    .then((fn) => {
      unlistenPanelDrag = fn
    })
    .catch(() => {})
})

function setStatus(msg: string) {
  if (statusTimer !== null) window.clearTimeout(statusTimer)
  status.value = msg
  if (msg) {
    statusTimer = window.setTimeout(() => {
      status.value = ''
      statusTimer = null
    }, 2200)
  }
}

onUnmounted(() => {
  if (statusTimer !== null) window.clearTimeout(statusTimer)
  if (copiedTimer !== null) window.clearTimeout(copiedTimer)
  unlistenPanelDrag?.()
})

const unpinnedCount = computed(() => records.value.length - pinnedCount.value)
const unpinnedFileCount = computed(() => fileRecords.value.length - filePinnedCount.value)

const filteredFiles = computed(() => {
  const q = (props.searchQuery ?? '').trim().toLowerCase()
  if (!q) return fileRecords.value
  return fileRecords.value.filter(
    f => f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q) || f.ext.toLowerCase().includes(q),
  )
})

// Restrained sandbar pier scene: only when the shelf is truly empty (never on search-no-results)
const showFilePier = computed(() => fileRecords.value.length === 0 && !(props.searchQuery ?? '').trim())

async function handleCopyFile(item: StashedFileItem, event?: MouseEvent) {
  const ok = await copyFile(item.id)
  if (!ok) {
    setStatus('复制失败，请检查文件是否仍存在')
    return
  }
  triggerPixelBurstFromEvent(event, 'accent', 6)
  copiedFileId.value = item.id
  setStatus('已复制文件 · 可直接 Ctrl+V 粘贴到微信/浏览器')
  if (copiedTimer !== null) window.clearTimeout(copiedTimer)
  copiedTimer = window.setTimeout(() => {
    copiedFileId.value = null
    copiedTimer = null
  }, 1600)
}

async function handleCopyFilePath(item: StashedFileItem, event?: MouseEvent) {
  const ok = await copyFilePath(item.id)
  if (ok) {
    triggerPixelBurstFromEvent(event, 'accent', 4)
    setStatus('已复制文件路径')
  }
}

async function handleOpenFile(item: StashedFileItem) {
  const ok = await openFile(item.id)
  if (!ok) setStatus('无法打开该文件')
}

async function handleRevealFile(item: StashedFileItem) {
  const ok = await revealFile(item.id)
  if (!ok) setStatus('无法在资源管理器中定位')
}

async function handleClearUnpinnedFiles() {
  confirmingClearFiles.value = false
  await clearUnpinnedFiles()
  setStatus('已清空未置顶文件引用')
}

const filteredRecords = computed(() => {
  const q = (props.searchQuery ?? '').trim().toLowerCase()
  return records.value.filter(item => {
    if (activeFilter.value === 'pinned' && !item.pinned) return false
    if (activeFilter.value === 'link' && item.kind !== 'link') return false
    if (activeFilter.value === 'code' && item.kind !== 'code') return false
    if (activeFilter.value === 'text' && item.kind !== 'text') return false
    if (q && !item.text.toLowerCase().includes(q)) return false
    return true
  })
})

const filterOptions: Array<{ id: 'all' | 'pinned' | ClipboardItemKind; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'pinned', label: '置顶' },
  { id: 'link', label: '链接' },
  { id: 'code', label: '代码' },
]

function kindLabel(kind: ClipboardItemKind): string {
  if (kind === 'link') return '链接'
  if (kind === 'code') return '代码'
  return '文本'
}

function isExpandable(item: ClipboardItem): boolean {
  if (item.text.length > 100) return true
  const lines = item.text.split(/\r?\n/)
  return lines.length > 3
}

function isExpanded(id: string): boolean {
  return expandedIds.value.has(id)
}

function toggleExpand(id: string) {
  const next = new Set(expandedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expandedIds.value = next
}

async function handleToggleEnabled(event: Event) {
  await setEnabled((event.target as HTMLInputElement).checked)
}

async function handleCopy(item: ClipboardItem, event?: MouseEvent) {
  const ok = await copyItem(item.id)
  if (!ok) {
    setStatus('复制失败，请重试')
    return
  }
  triggerPixelBurstFromEvent(event, 'accent', 5)
  copiedId.value = item.id
  setStatus('已写入剪贴板')
  if (copiedTimer !== null) window.clearTimeout(copiedTimer)
  copiedTimer = window.setTimeout(() => {
    copiedId.value = null
    copiedTimer = null
  }, 1400)
}

function handleToTodo(item: ClipboardItem, event: MouseEvent) {
  const firstLine = item.text.split(/\r?\n/).map(s => s.trim()).find(Boolean) ?? item.text.trim()
  const title = firstLine.length > 80 ? `${firstLine.slice(0, 79)}…` : firstLine
  if (!title) return
  addTask(title)
  triggerPixelBurstFromEvent(event, 'break', 6)
  setStatus('已添加到待办')
}

function handleToMemo(item: ClipboardItem, event: MouseEvent) {
  const lines = item.text.split(/\r?\n/)
  const firstLine = lines.map(s => s.trim()).find(Boolean) ?? '剪贴板摘录'
  const title = firstLine.length > 36 ? `${firstLine.slice(0, 35)}…` : firstLine
  const memo = addMemo()
  updateMemo(memo.id, { title, content: item.text })
  triggerPixelBurstFromEvent(event, 'accent', 6)
  setStatus('已保存到备忘录')
}

async function handleClearUnpinned() {
  confirmingClear.value = false
  await clearUnpinned()
  setStatus('已清空未置顶记录')
}
</script>

<template>
  <div class="clipboard-page">
    <div class="clip-top-bar">
      <BackButton @click="emit('back')" />
      <div class="clip-tabs" role="tablist" aria-label="剪贴板分类" :style="{ '--seg-count': 3, '--seg-index': activeTabIndex }">
        <span class="clip-tab-thumb" aria-hidden="true" />
        <button
          type="button"
          role="tab"
          class="clip-tab-btn"
          :class="{ active: activeTab === 'text' }"
          :aria-selected="activeTab === 'text'"
          @click="activeTab = 'text'"
        >
          <span>文本</span>
          <span class="tab-badge">{{ records.length }}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="clip-tab-btn"
          :class="{ active: activeTab === 'images' }"
          :aria-selected="activeTab === 'images'"
          @click="activeTab = 'images'"
        >
          <span>截图</span>
          <span class="tab-badge">{{ screenshotRecords.length }}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="clip-tab-btn"
          :class="{ active: activeTab === 'files' }"
          :aria-selected="activeTab === 'files'"
          @click="activeTab = 'files'"
        >
          <span>文件</span>
          <span class="tab-badge">{{ fileRecords.length }}</span>
        </button>
      </div>
    </div>

    <Transition name="clip-toast">
      <div v-if="status" class="clip-status-toast" role="status">{{ status }}</div>
    </Transition>

    <div v-if="activeTab === 'text'" class="clip-body">
      <div class="clip-controls-card">
        <div class="clip-switch-row">
          <label class="clip-toggle">
            <input class="clip-switch" type="checkbox" :checked="enabled" @change="handleToggleEnabled" />
            <span>自动记录文本</span>
          </label>
          <button
            type="button"
            class="clip-clear-btn"
            :disabled="unpinnedCount === 0"
            @click="confirmingClear = !confirmingClear"
          >
            清空未置顶
          </button>
        </div>

        <div class="bento-label clip-filter-label">筛选</div>
        <div class="clip-filter-row" role="group" aria-label="筛选剪贴板类型">
          <button
            v-for="opt in filterOptions"
            :key="opt.id"
            type="button"
            class="clip-filter-chip"
            :class="{ active: activeFilter === opt.id }"
            @click="activeFilter = opt.id"
          >
            {{ opt.label }}
            <span v-if="opt.id === 'pinned' && pinnedCount > 0" class="chip-num">{{ pinnedCount }}</span>
          </button>
        </div>

        <div v-if="confirmingClear" class="clip-confirm-bar">
          <span>清空 {{ unpinnedCount }} 条未置顶记录？（置顶项保留）</span>
          <div class="clip-confirm-actions">
            <button type="button" class="danger-btn" @click="handleClearUnpinned">确认</button>
            <button type="button" @click="confirmingClear = false">取消</button>
          </div>
        </div>
      </div>

      <p v-if="error" class="clip-error" role="alert">{{ error }}</p>

      <div v-if="filteredRecords.length === 0" class="clip-empty" :class="{ 'is-search-empty': searchQuery?.trim() }">
        <p class="clip-empty-title">
          {{ (searchQuery ?? '').trim() ? '没有匹配的剪贴板记录' : enabled ? '复制任意文本、链接或代码后会自动出现在这里' : '已暂停记录剪贴板文本' }}
        </p>
        <p v-if="!searchQuery?.trim()" class="clip-empty-sub">仅保存在本机 · 最多保留 40 条未置顶记录（7 天）· 置顶项永久保留</p>
      </div>

      <TransitionGroup
        v-else
        name="clip-vanish"
        tag="div"
        class="clip-list"
        @before-leave="el => triggerPixelDissolveAtElement(el, 'accent')"
      >
        <article
          v-for="item in filteredRecords"
          :key="item.id"
          class="clip-card"
          :class="{ pinned: item.pinned, copied: copiedId === item.id, expanded: isExpanded(item.id) }"
        >
          <div class="clip-card-main">
            <div class="clip-meta">
              <span class="clip-kind" :class="`kind-${item.kind}`">{{ kindLabel(item.kind) }}</span>
              <span v-if="item.pinned" class="clip-pin-tag">已置顶</span>
              <span class="clip-meta-spacer" />
              <span class="clip-chars">{{ item.charCount }} 字</span>
              <time class="clip-time">{{ formatNotifTime(item.time) }}</time>
            </div>
            <div
              class="clip-preview"
              :class="{
                'is-code': item.kind === 'code',
                'is-link': item.kind === 'link',
                'is-expanded': isExpanded(item.id),
              }"
            >
              {{ item.text }}
            </div>
            <button
              v-if="isExpandable(item)"
              type="button"
              class="clip-expand-toggle"
              @click="toggleExpand(item.id)"
            >
              {{ isExpanded(item.id) ? '收起全文' : '展开全文' }}
            </button>
          </div>

          <div class="clip-actions">
            <button type="button" class="clip-act primary" @click="handleCopy(item, $event)">
              {{ copiedId === item.id ? '已复制' : '复制' }}
            </button>
            <button type="button" class="clip-act" :class="{ active: item.pinned }" @click="togglePin(item.id)">
              {{ item.pinned ? '取消置顶' : '置顶' }}
            </button>
            <button type="button" class="clip-act" @click="handleToTodo(item, $event)">+待办</button>
            <button type="button" class="clip-act" @click="handleToMemo(item, $event)">+备忘</button>
            <button type="button" class="clip-act subtle" aria-label="移除" @click="removeItem(item.id)">移除</button>
          </div>
        </article>
      </TransitionGroup>
    </div>

    <div v-else-if="activeTab === 'images'" class="clip-body">
      <ScreenshotShelf />
    </div>

    <div v-else class="clip-body">
      <div class="file-drop-banner" :class="{ hovering: fileDropHover }">
        <div class="file-drop-copy">
          <strong>{{ fileDropHover ? '松手立即暂存文件' : '拖文件到灵动岛或此处暂存' }}</strong>
          <span>仅保存本机路径引用（不占额外内存）· 点击「复制文件」即可直接 Ctrl+V 发给微信 / 浏览器</span>
        </div>
        <button
          type="button"
          class="clip-clear-btn"
          :disabled="unpinnedFileCount === 0"
          @click="confirmingClearFiles = !confirmingClearFiles"
        >
          清空未置顶
        </button>
      </div>

      <div v-if="confirmingClearFiles" class="clip-confirm-bar">
        <span>清空 {{ unpinnedFileCount }} 条未置顶文件引用？（不会删除原文件）</span>
        <div class="clip-confirm-actions">
          <button type="button" class="danger-btn" @click="handleClearUnpinnedFiles">确认</button>
          <button type="button" @click="confirmingClearFiles = false">取消</button>
        </div>
      </div>

      <p v-if="fileError" class="clip-error" role="alert">{{ fileError }}</p>

      <div v-if="filteredFiles.length === 0" class="clip-empty" :class="{ 'is-search-empty': searchQuery?.trim() }">
        <div v-if="showFilePier" class="pier-scene" aria-hidden="true">
          <svg class="pier-svg" width="192" height="48" viewBox="0 0 96 24" shape-rendering="crispEdges">
            <g class="pier-waves pier-waves-a">
              <rect x="8" y="17" width="5" height="1" />
              <rect x="34" y="17" width="4" height="1" />
              <rect x="58" y="17" width="6" height="1" />
              <rect x="84" y="17" width="4" height="1" />
            </g>
            <g class="pier-waves pier-waves-b">
              <rect x="20" y="20" width="4" height="1" />
              <rect x="46" y="20" width="5" height="1" />
              <rect x="72" y="20" width="4" height="1" />
              <rect x="2" y="22" width="3" height="1" />
              <rect x="88" y="22" width="3" height="1" />
            </g>
            <rect class="pier-sand" x="0" y="13" width="26" height="3" />
            <rect class="pier-sand-shade" x="0" y="16" width="22" height="1" />
            <rect class="pier-post" x="24" y="12" width="2" height="8" />
            <rect class="pier-post" x="40" y="12" width="2" height="8" />
            <rect class="pier-post" x="56" y="12" width="2" height="8" />
            <rect class="pier-post" x="70" y="9" width="2" height="11" />
            <rect class="pier-deck" x="18" y="10" width="54" height="2" />
            <rect class="pier-deck-shade" x="18" y="12" width="54" height="1" />
            <rect class="pier-deck-glint" x="59" y="10" width="5" height="1" />
          </svg>
        </div>
        <p class="clip-empty-title">
          {{ (searchQuery ?? '').trim() ? '没有匹配的暂存文件' : '还没有暂存文件' }}
        </p>
        <p v-if="!searchQuery?.trim()" class="clip-empty-sub">从桌面或文件夹把任意文件拖到顶部灵动岛，即可自动收入这里</p>
      </div>

      <TransitionGroup
        v-else
        name="clip-vanish"
        tag="div"
        class="clip-list"
        @before-leave="el => triggerPixelDissolveAtElement(el, 'accent')"
      >
        <article
          v-for="item in filteredFiles"
          :key="item.id"
          class="clip-card file-card"
          :class="{ pinned: item.pinned, copied: copiedFileId === item.id, missing: !item.exists }"
        >
          <button
            type="button"
            class="clip-card-main file-card-main"
            :title="item.path"
            @click="handleCopyFile(item, $event)"
          >
            <div class="file-row-head">
              <span class="file-ext-badge" :class="{ 'is-dir': item.isDir }">
                {{ fileBadgeLabel(item.ext, item.isDir) }}
              </span>
              <div class="file-title-col">
                <div class="file-name-line">
                  <span class="file-name">{{ item.name }}</span>
                  <span v-if="item.pinned" class="clip-pin-tag">已置顶</span>
                  <span v-if="!item.exists" class="file-missing-tag">已移动</span>
                </div>
                <div class="file-sub-line">
                  <span>{{ formatFileSize(item.size, item.isDir) }}</span>
                  <span>·</span>
                  <span class="file-path-snip">{{ item.path }}</span>
                  <time class="clip-time">{{ formatNotifTime(item.time) }}</time>
                </div>
              </div>
            </div>
          </button>

          <div class="clip-actions">
            <button
              type="button"
              class="clip-act primary"
              :disabled="!item.exists"
              @click="handleCopyFile(item, $event)"
            >
              {{ copiedFileId === item.id ? '已复制 ✓' : '复制文件' }}
            </button>
            <button type="button" class="clip-act" :disabled="!item.exists" @click="handleOpenFile(item)">打开</button>
            <button type="button" class="clip-act" :disabled="!item.exists" @click="handleRevealFile(item)">定位</button>
            <button type="button" class="clip-act" @click="handleCopyFilePath(item, $event)">路径</button>
            <button type="button" class="clip-act" :class="{ active: item.pinned }" @click="toggleFilePin(item.id)">
              {{ item.pinned ? '取消置顶' : '置顶' }}
            </button>
            <button type="button" class="clip-act subtle" aria-label="移除" @click="removeFileItem(item.id)">移除</button>
          </div>
        </article>
      </TransitionGroup>
    </div>
  </div>
</template>

<style scoped>
@reference "../styles.css";

.clipboard-page {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  gap: 10px;
  min-height: 0;
  overflow: hidden;
  padding: 10px 12px 12px;
  color: var(--v2-ink);
  font-family: var(--font-ui);
}

.clip-top-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  min-width: 0;
}

.clip-tabs {
  position: relative;
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-columns: repeat(var(--seg-count, 3), minmax(0, 1fr));
  padding: 2px;
  border-radius: 11px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
  flex-shrink: 0;
}

.clip-tab-thumb {
  position: absolute;
  top: 2px;
  bottom: 2px;
  left: 2px;
  width: calc((100% - 4px) / var(--seg-count, 3));
  border-radius: 8px;
  background: var(--v2-surface);
  border: 1px solid var(--active-border);
  box-shadow: var(--active-edge-highlight);
  transform: translate3d(calc(var(--seg-index, 0) * 100%), 0, 0);
  transition: transform var(--panel-touch-duration) var(--panel-touch-ease);
  pointer-events: none;
  z-index: 0;
}

.clip-tab-btn {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 26px;
  padding: 0 4px;
  border: 0;
  background: transparent;
  color: var(--v2-secondary);
  font-family: inherit;
  font-size: 12px;
  font-weight: 550;
  white-space: nowrap;
  cursor: pointer;
  border-radius: 7px;
  transition: color 140ms ease;
}

.clip-tab-btn:hover {
  color: var(--v2-ink);
}

.clip-tab-btn.active {
  color: var(--v2-accent);
  font-weight: 650;
}

.tab-badge {
  padding: 0 5px;
  min-width: 16px;
  height: 15px;
  border-radius: 5px;
  background: var(--ui-well);
  color: var(--v2-secondary);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 15px;
  font-variant-numeric: tabular-nums;
}

.clip-tab-btn.active .tab-badge {
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
}

.clip-status-toast {
  position: absolute;
  left: 50%;
  bottom: 14px;
  z-index: 20;
  transform: translateX(-50%);
  max-width: calc(100% - 28px);
  padding: 5px 12px;
  border-radius: 999px;
  background: var(--v2-popover);
  border: 1px solid color-mix(in srgb, var(--v2-accent) 34%, var(--v2-line));
  box-shadow: 0 6px 18px var(--v2-shadow);
  color: var(--v2-accent);
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
}

.clip-toast-enter-active,
.clip-toast-leave-active {
  transition: opacity 160ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.clip-toast-enter-from,
.clip-toast-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(6px);
}

.clip-body {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
  scrollbar-gutter: stable both-edges;
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding-block-end: 16px;
  overscroll-behavior: contain;
}

.clip-body > * {
  flex-shrink: 0;
}

.clip-controls-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 9px var(--bento-inset);
  border-radius: 13px;
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  box-shadow: var(--card-hairline);
  flex-shrink: 0;
}

.bento-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 650;
  color: var(--v2-secondary);
}

.bento-label::before {
  content: '';
  width: 5px;
  height: 5px;
  border-radius: 1px;
  background: var(--v2-accent);
  opacity: 0.8;
  flex-shrink: 0;
}

.clip-switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.clip-toggle {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 500;
  color: var(--v2-ink);
  cursor: pointer;
}

.clip-switch {
  appearance: none;
  -webkit-appearance: none;
  position: relative;
  width: 32px;
  height: 18px;
  margin: 0;
  border-radius: 6px;
  border: 1px solid var(--v2-line);
  background: color-mix(in srgb, var(--v2-ink) 8%, transparent);
  cursor: pointer;
  flex-shrink: 0;
}

.clip-switch::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 12px;
  height: 12px;
  border-radius: 3px;
  background: var(--v2-surface);
  border: 1px solid var(--v2-line);
  box-shadow: var(--pixel-keycap);
}

.clip-switch:checked {
  background: var(--v2-accent);
  border-color: var(--active-fill-border);
  box-shadow: var(--active-fill-highlight);
}

.clip-switch:checked::after {
  transform: translateX(14px);
  background: var(--v2-on-accent);
  border-color: transparent;
}

.clip-clear-btn {
  padding: 4px 10px;
  border-radius: 7px;
  white-space: nowrap;
  flex-shrink: 0;
  border: 1px solid var(--v2-line);
  background: var(--ui-well);
  color: var(--v2-secondary);
  font-family: inherit;
  font-size: 11px;
  font-weight: 550;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
}

.clip-clear-btn:hover:not(:disabled) {
  background: var(--ui-hover);
  color: var(--v2-ink);
  border-color: var(--v2-accent);
}

.clip-clear-btn:disabled {
  opacity: 0.42;
  cursor: default;
}

.clip-filter-label {
  align-self: flex-start;
}

.clip-filter-row {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: var(--ui-well);
}

.clip-filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--v2-muted);
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}

.clip-filter-chip:hover {
  color: var(--v2-ink);
}

.clip-filter-chip.active {
  background: var(--v2-accent);
  box-shadow: inset 0 0 0 1px var(--active-fill-border), var(--active-fill-highlight);
  color: var(--v2-on-accent);
  font-weight: 600;
}

.chip-num {
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  opacity: 0.85;
}

.clip-confirm-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 9px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--v2-danger) 9%, var(--ui-well));
  border: 1px solid color-mix(in srgb, var(--v2-danger) 28%, var(--v2-line));
  font-size: 11px;
  color: var(--v2-ink);
}

.clip-confirm-actions {
  display: inline-flex;
  gap: 5px;
  flex-shrink: 0;
}

.clip-confirm-actions button {
  padding: 3px 8px;
  border-radius: 6px;
  border: 1px solid var(--v2-line);
  background: var(--v2-surface);
  color: var(--v2-secondary);
  font-family: inherit;
  font-size: 10.5px;
  cursor: pointer;
}

.clip-confirm-actions .danger-btn {
  background: color-mix(in srgb, var(--v2-danger) 15%, transparent);
  border-color: color-mix(in srgb, var(--v2-danger) 36%, transparent);
  color: var(--v2-danger);
  font-weight: 600;
}

.clip-error {
  margin: 0;
  padding: 7px 10px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--v2-danger) 10%, var(--v2-surface));
  color: var(--v2-danger);
  font-size: 11px;
}

.clip-empty {
  display: grid;
  justify-items: center;
  row-gap: 4px;
  padding: 16px var(--bento-inset);
  text-align: center;
  border-radius: 13px;
  border: 1px solid var(--card-border);
  background: var(--card-bg);
  box-shadow: var(--card-hairline);
}

.clip-empty.is-search-empty {
  border-color: transparent;
  background: transparent;
  box-shadow: none;
}

.clip-empty-title {
  margin: 0;
  font-size: 12px;
  line-height: var(--empty-copy-line-height);
  font-weight: 500;
  color: var(--v2-secondary);
}

.clip-empty-sub {
  margin: 0;
  max-inline-size: 30em;
  font-size: 11px;
  line-height: var(--empty-copy-line-height);
  color: var(--v2-secondary);
}

/* Empty FileShelf: restrained sandbar pier (no crates, no gamification) */
.pier-scene {
  display: flex;
  justify-content: center;
  max-width: 100%;
  margin-block-end: 3px;
  margin-inline: auto;
  pointer-events: none;
}

.pier-svg {
  display: block;
  max-width: 100%;
  height: auto;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
}

.pier-waves {
  fill: color-mix(in srgb, var(--v2-accent) 58%, transparent);
}

.pier-waves-a {
  animation: pier-wave-a 9s steps(6, end) infinite alternate;
}

.pier-waves-b {
  animation: pier-wave-b 12s steps(6, end) infinite alternate;
}

.pier-sand {
  fill: color-mix(in srgb, #d9c9a3 78%, transparent);
}

.pier-sand-shade {
  fill: color-mix(in srgb, #b9a684 70%, transparent);
}

.pier-deck {
  fill: var(--v2-secondary);
  filter: var(--pixel-outline);
}

.pier-deck-glint {
  fill: color-mix(in srgb, var(--v2-accent) 58%, var(--v2-secondary));
}

.pier-deck-shade {
  fill: color-mix(in srgb, var(--v2-muted) 60%, transparent);
}

.pier-post {
  fill: color-mix(in srgb, var(--v2-muted) 78%, transparent);
}

@keyframes pier-wave-a {
  from { transform: translateX(-3px); }
  to { transform: translateX(3px); }
}

@keyframes pier-wave-b {
  from { transform: translateX(3px); }
  to { transform: translateX(-3px); }
}

@media (prefers-reduced-motion: reduce) {
  .clip-tab-thumb { transition: none; }

  .pier-waves-a,
  .pier-waves-b {
    animation: none;
  }
}

.file-drop-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 9px 11px;
  border-radius: 11px;
  border: 1px dashed var(--v2-line);
  background: var(--v2-surface);
  transition: border-color 160ms ease, background-color 160ms ease;
}

.file-drop-banner.hovering {
  border-color: var(--v2-accent);
  background: var(--v2-accent-soft);
}

.file-drop-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.file-drop-copy strong {
  font-size: 11.5px;
  font-weight: 650;
  color: var(--v2-ink);
}

.file-drop-copy span {
  font-size: 10px;
  color: var(--v2-muted);
  line-height: 1.4;
}

.file-card.missing {
  opacity: 0.62;
}

.file-row-head {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.file-ext-badge {
  width: 34px;
  height: 30px;
  border-radius: 7px;
  background: var(--v2-accent-soft);
  border: 1px solid color-mix(in srgb, var(--v2-accent) 26%, transparent);
  color: var(--v2-accent);
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.file-ext-badge.is-dir {
  background: color-mix(in srgb, var(--v2-break) 15%, transparent);
  border-color: color-mix(in srgb, var(--v2-break) 28%, transparent);
  color: var(--v2-break);
}

.file-title-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.file-name-line {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.file-name {
  font-size: 12px;
  font-weight: 600;
  color: var(--v2-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.file-missing-tag {
  padding: 0 5px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--v2-danger) 14%, transparent);
  color: var(--v2-danger);
  font-size: 9.5px;
  font-weight: 600;
  flex-shrink: 0;
}

.file-sub-line {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 10px;
  color: var(--v2-muted);
  min-width: 0;
}

.file-path-snip {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-family: var(--font-mono);
  font-size: 9.5px;
}

.clip-act:disabled {
  opacity: 0.42;
  cursor: default;
}

.clip-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding-bottom: 10px;
}

.clip-card {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 9px 10px 8px;
  border-radius: 13px;
  background: var(--v2-surface);
  border: 1px solid var(--v2-line-soft);
  box-shadow: inset 0 1px 0 var(--v2-specular);
  transition: border-color 160ms ease, background-color 160ms ease;
}

.clip-card:hover {
  border-color: color-mix(in srgb, var(--v2-accent) 26%, var(--v2-line));
}

.clip-card.pinned {
  border-color: color-mix(in srgb, var(--v2-accent) 30%, var(--v2-line));
  background:
    radial-gradient(ellipse at 95% 0, var(--v2-glow), transparent 62%),
    var(--v2-surface);
}

.clip-card.copied {
  border-color: color-mix(in srgb, var(--v2-accent) 55%, var(--v2-line));
}

.clip-card-main {
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font-family: inherit;
  text-align: left;
}

.file-card-main {
  cursor: pointer;
}

.clip-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
  color: var(--v2-muted);
  min-width: 0;
}

.clip-kind {
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--ui-well);
  color: var(--v2-secondary);
  font-weight: 600;
}

.clip-kind.kind-link {
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
}

.clip-kind.kind-code {
  background: color-mix(in srgb, var(--v2-break) 12%, transparent);
  color: var(--v2-break);
}

.clip-pin-tag {
  color: var(--v2-accent);
  font-weight: 600;
}

.clip-meta-spacer {
  flex: 1;
}

.clip-chars,
.clip-time {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.clip-preview {
  font-size: 12px;
  line-height: 1.5;
  color: var(--v2-ink);
  overflow-wrap: anywhere;
  word-break: break-word;
  white-space: pre-wrap;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  overflow: hidden;
  user-select: text;
  -webkit-user-select: text;
  cursor: text;
}

.clip-preview.is-expanded {
  display: block;
  -webkit-line-clamp: unset;
  overflow: visible;
}

.clip-expand-toggle {
  align-self: flex-start;
  margin-top: 1px;
  padding: 1px 6px;
  border-radius: 5px;
  border: 0;
  background: var(--ui-well);
  color: var(--v2-accent);
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 550;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}

.clip-expand-toggle:hover {
  background: var(--v2-accent-soft);
}

.clip-preview.is-code {
  font-family: var(--font-mono);
  font-size: 11px;
  padding: 5px 7px;
  border-radius: 7px;
  background: var(--ui-well);
}

.clip-preview.is-link {
  color: var(--v2-accent);
}

.clip-actions {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  padding-top: 5px;
  border-top: 1px solid var(--v2-line-soft);
}

.clip-act {
  padding: 2px 8px;
  min-height: 23px;
  border-radius: 6px;
  border: 1px solid var(--v2-line);
  background: var(--ui-well);
  color: var(--v2-ink);
  font-family: inherit;
  font-size: 11px;
  font-weight: 550;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
}

.clip-act:hover {
  background: var(--ui-hover);
  color: var(--v2-ink);
  border-color: color-mix(in srgb, var(--v2-accent) 34%, var(--v2-line));
}

.clip-act.primary {
  background: var(--v2-accent-soft);
  border-color: color-mix(in srgb, var(--v2-accent) 36%, transparent);
  color: var(--v2-accent);
  font-weight: 650;
}

.clip-act.primary:hover {
  background: var(--v2-accent);
  color: var(--v2-on-accent);
}

.clip-act.active {
  color: var(--v2-accent);
  border-color: color-mix(in srgb, var(--v2-accent) 36%, transparent);
}

.clip-act.subtle {
  margin-left: auto;
  color: var(--v2-secondary);
}

.clip-act.subtle:hover {
  color: var(--v2-danger);
  border-color: color-mix(in srgb, var(--v2-danger) 30%, transparent);
}

.clip-vanish-leave-active {
  transition: opacity 150ms steps(3, end), max-height 180ms steps(4, end);
  max-height: 160px;
  overflow: hidden;
}

.clip-vanish-leave-to {
  opacity: 0;
  max-height: 0;
  padding-top: 0;
  padding-bottom: 0;
  border-width: 0;
}
</style>
