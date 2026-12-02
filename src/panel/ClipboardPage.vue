<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useClipboardHistory, type ClipboardItem, type ClipboardItemKind } from '../composables/useClipboardHistory'
import { useScreenshots } from '../composables/useScreenshots'
import { formatNotifTime } from '../composables/useNotifications'
import { useTasks } from '../composables/useTasks'
import { useMemos } from '../composables/useMemos'
import BackButton from './BackButton.vue'
import ScreenshotShelf from './ScreenshotShelf.vue'
import { triggerPixelBurstFromEvent, triggerPixelDissolveAtElement } from '../utils/pixelSpark'

const props = defineProps<{
  searchQuery?: string
  initialTab?: 'text' | 'images'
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
const { addTask } = useTasks()
const { addMemo, updateMemo } = useMemos()

const activeTab = ref<'text' | 'images'>(props.initialTab ?? 'text')
watch(() => props.initialTab, (tab) => {
  if (tab === 'text' || tab === 'images') activeTab.value = tab
})
const activeFilter = ref<'all' | 'pinned' | ClipboardItemKind>('all')
const copiedId = ref<string | null>(null)
const status = ref('')
const confirmingClear = ref(false)
let statusTimer: number | null = null
let copiedTimer: number | null = null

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
})

const unpinnedCount = computed(() => records.value.length - pinnedCount.value)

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
      <div class="clip-tabs" role="tablist" aria-label="剪贴板分类" :style="{ '--seg-index': activeTab === 'images' ? 1 : 0 }">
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
      </div>
      <span v-if="status" class="clip-status-pill" role="status">{{ status }}</span>
    </div>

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

      <div v-if="filteredRecords.length === 0" class="clip-empty">
        <p class="clip-empty-title">
          {{ (searchQuery ?? '').trim() ? '没有匹配的剪贴板记录' : enabled ? '复制任意文本、链接或代码后会自动出现在这里' : '已暂停记录剪贴板文本' }}
        </p>
        <p class="clip-empty-sub">仅保存在本机 · 最多保留 40 条未置顶记录（7 天）· 置顶项永久保留</p>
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
          :class="{ pinned: item.pinned, copied: copiedId === item.id }"
        >
          <button
            type="button"
            class="clip-card-main"
            title="点击立即复制"
            @click="handleCopy(item, $event)"
          >
            <div class="clip-meta">
              <span class="clip-kind" :class="`kind-${item.kind}`">{{ kindLabel(item.kind) }}</span>
              <span v-if="item.pinned" class="clip-pin-tag">已置顶</span>
              <span class="clip-meta-spacer" />
              <span class="clip-chars">{{ item.charCount }} 字</span>
              <time class="clip-time">{{ formatNotifTime(item.time) }}</time>
            </div>
            <div class="clip-preview" :class="{ 'is-code': item.kind === 'code', 'is-link': item.kind === 'link' }">
              {{ item.text }}
            </div>
          </button>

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

    <div v-else class="clip-body">
      <ScreenshotShelf />
    </div>
  </div>
</template>

<style scoped>
@reference "../styles.css";

.clipboard-page {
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
  grid-template-columns: repeat(2, minmax(0, 1fr));
  padding: 2px;
  border-radius: 10px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
}

.clip-tab-thumb {
  position: absolute;
  top: 2px;
  bottom: 2px;
  left: 2px;
  width: calc((100% - 4px) / 2);
  border-radius: 8px;
  background: var(--v2-surface);
  border: 1px solid color-mix(in srgb, var(--v2-accent) 22%, var(--v2-line));
  box-shadow: var(--floating-pill-shadow);
  transform: translate3d(calc(var(--seg-index, 0) * 100%), 0, 0);
  transition: transform 220ms cubic-bezier(0.22, 1.06, 0.36, 1);
  pointer-events: none;
  z-index: 0;
}

.clip-tab-btn {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 26px;
  border: 0;
  background: transparent;
  color: var(--v2-muted);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 500;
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
  color: var(--v2-muted);
  font-size: 10px;
  font-weight: 600;
  line-height: 15px;
  font-variant-numeric: tabular-nums;
}

.clip-tab-btn.active .tab-badge {
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
}

.clip-status-pill {
  flex-shrink: 0;
  padding: 3px 8px;
  border-radius: 7px;
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
  font-size: 10.5px;
  font-weight: 600;
  white-space: nowrap;
}

.clip-body {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 0 2px 16px 0;
  overscroll-behavior: contain;
}

.clip-body > * {
  flex-shrink: 0;
}

.clip-controls-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 9px 10px;
  border-radius: 12px;
  background: var(--v2-surface);
  border: 1px solid var(--v2-line-soft);
  box-shadow: inset 0 1px 0 var(--v2-specular);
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
  transition: background-color 160ms ease, border-color 160ms ease;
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
  transition: transform 200ms cubic-bezier(0.22, 1.08, 0.36, 1), background-color 160ms ease;
}

.clip-switch:checked {
  background: var(--v2-accent);
  border-color: color-mix(in srgb, #000 16%, var(--v2-accent));
}

.clip-switch:checked::after {
  transform: translate3d(14px, 0, 0);
  background: var(--v2-on-accent);
  border-color: transparent;
}

.clip-clear-btn {
  padding: 3px 8px;
  border-radius: 7px;
  border: 1px solid var(--v2-line);
  background: var(--ui-well);
  color: var(--v2-secondary);
  font-family: inherit;
  font-size: 10.5px;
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

.clip-filter-row {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.clip-filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  border-radius: 7px;
  border: 1px solid var(--v2-line-soft);
  background: var(--ui-well);
  color: var(--v2-secondary);
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
}

.clip-filter-chip:hover {
  background: var(--ui-hover);
  color: var(--v2-ink);
}

.clip-filter-chip.active {
  background: var(--v2-accent-soft);
  border-color: color-mix(in srgb, var(--v2-accent) 34%, transparent);
  color: var(--v2-accent);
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
  padding: 26px 14px;
  text-align: center;
  border-radius: 12px;
  background: var(--v2-surface);
  border: 1px dashed var(--v2-line);
}

.clip-empty-title {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 500;
  color: var(--v2-secondary);
}

.clip-empty-sub {
  margin: 0;
  font-size: 10.5px;
  color: var(--v2-muted);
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
  border-radius: 12px;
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
  padding: 2px 7px;
  min-height: 22px;
  border-radius: 6px;
  border: 1px solid var(--v2-line-soft);
  background: var(--ui-well);
  color: var(--v2-secondary);
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
}

.clip-act:hover {
  background: var(--ui-hover);
  color: var(--v2-ink);
  border-color: var(--v2-line);
}

.clip-act.primary {
  background: var(--v2-accent-soft);
  border-color: color-mix(in srgb, var(--v2-accent) 28%, transparent);
  color: var(--v2-accent);
  font-weight: 600;
}

.clip-act.primary:hover {
  background: var(--v2-accent);
  color: var(--v2-on-accent);
}

.clip-act.active {
  color: var(--v2-accent);
  border-color: color-mix(in srgb, var(--v2-accent) 32%, transparent);
}

.clip-act.subtle {
  margin-left: auto;
  color: var(--v2-muted);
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
