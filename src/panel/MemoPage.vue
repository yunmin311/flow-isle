<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useMemos, type Memo } from '../composables/useMemos'
import MemoEditor from './MemoEditor.vue'
import MemoCategoryDialog from './MemoCategoryDialog.vue'
import MemoCategoryDropdown from './MemoCategoryDropdown.vue'
import MemoCategoryTag from './MemoCategoryTag.vue'
import BackButton from './BackButton.vue'
import PixelIcon from '../components/PixelIcon.vue'
import { triggerPixelBurstFromEvent, triggerPixelDissolveAtElement } from '../utils/pixelSpark'

const props = defineProps<{ searchQuery?: string }>()
const emit = defineEmits<{
  back: []
}>()

const { categories, currentCategoryId, filteredMemos, memoCount, addMemo, updateMemo, deleteMemo, togglePin, getDisplayTitle } = useMemos()

// View state
const view = ref<'list' | 'edit'>('list')
const editingMemo = ref<Memo | null>(null)
const showCategoryDialog = ref(false)

// Format time display
function formatTime(timestamp: number): string {
  const date = new Date(timestamp)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000)
  const dateStart = new Date(date.getFullYear(), date.getMonth(), date.getDate())

  // Today
  if (dateStart.getTime() === today.getTime()) {
    const hours = date.getHours().toString().padStart(2, '0')
    const minutes = date.getMinutes().toString().padStart(2, '0')
    return `今天 ${hours}:${minutes}`
  }

  // Yesterday
  if (dateStart.getTime() === yesterday.getTime()) {
    return '昨天'
  }

  // This week (within 7 days)
  const weekAgo = today.getTime() - 7 * 24 * 60 * 60 * 1000
  if (dateStart.getTime() > weekAgo) {
    const weekdays = ['日', '一', '二', '三', '四', '五', '六']
    return `星期${weekdays[date.getDay()]}`
  }

  // Other dates
  const month = (date.getMonth() + 1).toString().padStart(2, '0')
  const day = date.getDate().toString().padStart(2, '0')
  return `${month}-${day}`
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\u00A0|\u200B/g, ' ')
}

function countImages(content: string): number {
  const matches = content.match(/<img\b/gi)
  return matches ? matches.length : 0
}

// Extract plain text preview from HTML content (never show "无内容" when images exist)
function getContentPreview(content: string, maxLength: number = 40): string {
  const plainText = decodeHtmlEntities(content.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
  const imgCount = countImages(content)
  if (plainText.length === 0) {
    return imgCount > 0 ? '【图片】' : '无内容'
  }
  const snippet = plainText.length <= maxLength ? plainText : plainText.slice(0, maxLength) + '...'
  return imgCount > 0 ? `【图片】${snippet}` : snippet
}

// Cache plain-text content for search (avoid repeated regex on every keystroke)
const plainTextCache = new Map<string, string>()
function getPlainContent(memo: Memo): string {
  const cached = plainTextCache.get(memo.id)
  if (cached !== undefined) return cached
  const text = memo.content.replace(/<[^>]+>/g, '').trim().toLowerCase()
  plainTextCache.set(memo.id, text)
  return text
}

// Invalidate cache when memo content changes (purge stale entries periodically)
const filteredMemosIds = computed(() => new Set(filteredMemos.value.map(m => m.id)))
watch(filteredMemosIds, (ids) => {
  for (const key of plainTextCache.keys()) {
    if (!ids.has(key)) plainTextCache.delete(key)
  }
})

// Search matching
function memoMatchesQuery(memo: Memo, query: string): boolean {
  if (!query) return true
  const q = query.trim().toLowerCase()
  if (!q) return true
  if (memo.title.toLowerCase().includes(q)) return true
  if (getPlainContent(memo).includes(q)) return true
  return false
}

const displayMemos = computed<Memo[]>(() => {
  const q = props.searchQuery ?? ''
  if (!q.trim()) return filteredMemos.value
  return filteredMemos.value.filter(m => memoMatchesQuery(m, q))
})

// Calm pixel clouds only on the genuine empty state (never on search-no-results)
const showEmptyClouds = computed(() => memoCount.value === 0 && !props.searchQuery?.trim())

// 13x5 pixel cloud sprite
const CLOUD_GRID = [
  '...####......',
  '.#########...',
  '#############',
  '############.',
  '.##########..',
] as const

const CLOUD_CELLS = CLOUD_GRID.flatMap((row, y) =>
  [...row].flatMap((ch, x) => (ch === '#' ? [{ x, y }] : [])),
)

// Create new memo
function handleNewMemo() {
  const memo = addMemo(currentCategoryId.value)
  editingMemo.value = memo
  view.value = 'edit'
}

// Edit existing memo
function handleEditMemo(memo: Memo) {
  editingMemo.value = memo
  view.value = 'edit'
}

// Handle memo update from editor
function handleMemoUpdate(patch: Partial<Pick<Memo, 'title' | 'content' | 'categoryId' | 'isPinned'>>) {
  if (editingMemo.value) {
    updateMemo(editingMemo.value.id, patch)
  }
}

// Handle memo delete from editor
function handleMemoDelete() {
  if (editingMemo.value) {
    deleteMemo(editingMemo.value.id)
    view.value = 'list'
    editingMemo.value = null
  }
}

// Back to list from editor
function handleBackToList(isEmpty: boolean) {
  // Delete empty memo if user didn't add any content
  if (isEmpty && editingMemo.value) {
    deleteMemo(editingMemo.value.id)
  }
  view.value = 'list'
  editingMemo.value = null
}

// Toggle pin status
function handleTogglePin(memo: Memo, event: Event) {
  event.stopPropagation()
  const willPin = !memo.isPinned
  togglePin(memo.id)
  if (willPin) triggerPixelBurstFromEvent(event, 'gold', 8)
}

// Delete memo - show confirmation dialog
const showDeleteConfirm = ref(false)
const pendingDeleteMemoId = ref<string | null>(null)

function handleDeleteMemo(memo: Memo, event: Event) {
  event.stopPropagation()
  pendingDeleteMemoId.value = memo.id
  showDeleteConfirm.value = true
}

function confirmDeleteMemo() {
  if (pendingDeleteMemoId.value) {
    const card = document.querySelector(`.memo-item[data-memo-id="${CSS.escape(pendingDeleteMemoId.value)}"]`) as HTMLElement | null
    if (card) triggerPixelDissolveAtElement(card, 'accent')
    deleteMemo(pendingDeleteMemoId.value)
  }
  showDeleteConfirm.value = false
  pendingDeleteMemoId.value = null
}

function cancelDeleteMemo() {
  showDeleteConfirm.value = false
  pendingDeleteMemoId.value = null
}

// Open category dialog
function handleManageCategories() {
  showCategoryDialog.value = true
}

// Close category dialog
function handleCloseCategoryDialog() {
  showCategoryDialog.value = false
}
</script>

<template>
  <div class="memo-page">
    <!-- List View -->
    <template v-if="view === 'list'">
      <!-- Header: 返回 + 功能按钮 -->
      <div class="memo-header">
        <BackButton @click="emit('back')" />
        <div class="header-actions">
          <!-- 分类选择 -->
          <MemoCategoryDropdown
            v-model="currentCategoryId"
            :categories="categories"
            size="small"
            @new-category="handleManageCategories"
          />
          <!-- 条数显示 -->
          <span class="memo-count-badge">{{ memoCount }} 条</span>
          <!-- 分类设置 -->
          <button class="header-icon-btn" @click="handleManageCategories" title="管理分类">
            <PixelIcon name="gear" :size="16" />
          </button>
          <!-- 新建 -->
          <button class="header-new-btn" @click="handleNewMemo" title="新建备忘录">
            <PixelIcon name="plus" :size="12" />
            <span>新建</span>
          </button>
        </div>
      </div>

      <!-- Memo List -->
      <div class="memo-list">
        <div
          v-for="memo in displayMemos"
          :key="memo.id"
          :data-memo-id="memo.id"
          class="memo-item"
          :class="{ 'is-pinned': memo.isPinned }"
          @click="handleEditMemo(memo)"
        >
          <div class="memo-item-header">
            <span class="memo-item-title">{{ getDisplayTitle(memo) }}</span>
            <div class="memo-item-actions">
              <button
                class="action-btn pin-btn"
                :class="{ 'is-pinned': memo.isPinned }"
                @click="(e) => handleTogglePin(memo, e)"
                :title="memo.isPinned ? '取消收藏置顶' : '收藏并置顶'"
                :aria-label="memo.isPinned ? '取消收藏置顶' : '收藏并置顶'"
              >
                <svg
                  v-if="memo.isPinned"
                  class="px-pin-star"
                  width="12"
                  height="12"
                  viewBox="0 0 16 16"
                  fill="currentColor"
                  stroke="currentColor"
                  stroke-width="1.2"
                  stroke-linejoin="miter"
                  aria-hidden="true"
                >
                  <polygon points="8 1.75 9.9 5.65 14.2 6.25 11.1 9.25 11.85 13.5 8 11.45 4.15 13.5 4.9 9.25 1.8 6.25 6.1 5.65" />
                </svg>
                <svg
                  v-else
                  class="px-pin-star"
                  width="12"
                  height="12"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-linejoin="miter"
                  aria-hidden="true"
                >
                  <polygon points="8 1.75 9.9 5.65 14.2 6.25 11.1 9.25 11.85 13.5 8 11.45 4.15 13.5 4.9 9.25 1.8 6.25 6.1 5.65" />
                </svg>
              </button>
              <button
                class="action-btn delete-btn"
                @click="(e) => handleDeleteMemo(memo, e)"
                title="删除"
              >
                <PixelIcon name="trash" :size="12" />
              </button>
            </div>
          </div>
          <div class="memo-item-meta">
            <span v-if="memo.isPinned" class="memo-pinned-tag">已置顶</span>
            <MemoCategoryTag :category-id="memo.categoryId" />
            <span class="memo-item-time">{{ formatTime(memo.updatedAt) }}</span>
          </div>
          <div class="memo-item-preview">{{ getContentPreview(memo.content) }}</div>
        </div>

        <!-- Empty State -->
        <div v-if="displayMemos.length === 0" class="memo-empty-state" :class="{ 'is-search-empty': searchQuery?.trim() }">
          <div v-if="showEmptyClouds" class="memo-cloud-strip" aria-hidden="true">
            <svg
              v-for="n in 3"
              :key="n"
              class="px-cloud"
              :class="`px-cloud-${n}`"
              width="13"
              height="5"
              viewBox="0 0 13 5"
              shape-rendering="crispEdges"
            >
              <rect
                v-for="(cell, ci) in CLOUD_CELLS"
                :key="ci"
                :x="cell.x"
                :y="cell.y"
                width="1"
                height="1"
              />
            </svg>
          </div>
          <div class="empty-text">{{ searchQuery?.trim() ? '没有匹配的备忘录' : '还没有备忘录' }}</div>
          <button v-if="!searchQuery?.trim()" class="empty-action-btn" @click="handleNewMemo">
            <PixelIcon name="plus" :size="12" />
            新建一条
          </button>
        </div>
      </div>

    </template>

    <!-- Edit View -->
    <template v-else-if="view === 'edit' && editingMemo">
      <MemoEditor
        :memo="editingMemo"
        :categories="categories.filter(c => !c.isDefault || c.id !== 'all')"
        @update="handleMemoUpdate"
        @delete="handleMemoDelete"
        @back="handleBackToList"
      />
    </template>

    <!-- Delete Confirmation Dialog -->
    <div v-if="showDeleteConfirm" class="delete-dialog-overlay" @click="cancelDeleteMemo">
      <div class="delete-dialog" @click.stop>
        <div class="delete-dialog-title">删除备忘录</div>
        <div class="delete-dialog-content">确定要删除这条备忘录吗？此操作无法撤销。</div>
        <div class="delete-dialog-actions">
          <button class="dialog-btn cancel-btn" @click="cancelDeleteMemo">取消</button>
          <button class="dialog-btn confirm-btn" @click="confirmDeleteMemo">删除</button>
        </div>
      </div>
    </div>

    <!-- Category Dialog -->
    <MemoCategoryDialog
      v-if="showCategoryDialog"
      @close="handleCloseCategoryDialog"
    />
  </div>
</template>

<style scoped>
@reference "../styles.css";

.memo-page {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
  width: 100%;
  background: transparent;
  color: var(--v2-ink);
  overflow: hidden;
}
/* Header - 返回 + 功能按钮 */
.memo-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid var(--v2-line);;
  flex-shrink: 0;
  gap: 12px;
}

.back-btn {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line);;
  color: var(--v2-secondary);
  font-size: 14px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
  flex-shrink: 0;
}

.back-btn:hover {
  background: var(--ui-hover);
  border-color: var(--v2-muted);
  color: var(--v2-ink);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  justify-content: flex-end;
}

.memo-count-badge {
  font-size: 10.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--v2-secondary);
  padding: 4px 8px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line);
  border-radius: 6px;
  white-space: nowrap;
}

.header-icon-btn {
  width: 28px;
  height: 28px;
  border-radius: 7px;
  background: var(--v2-surface);
  border: 1px solid var(--v2-line);
  box-shadow: var(--pixel-keycap);
  color: var(--v2-secondary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background-color 160ms ease, border-color 160ms ease, color 160ms ease, transform 120ms ease;
  flex-shrink: 0;
}

.header-icon-btn:hover {
  background: var(--ui-hover);
  border-color: color-mix(in srgb, var(--v2-accent) 32%, var(--v2-line));
  color: var(--v2-ink);
}

.header-icon-btn:active {
  transform: translate3d(0, 1px, 0);
  box-shadow: var(--pixel-keycap-pressed);
}

.header-new-btn {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 0 10px;
  height: 28px;
  border-radius: 7px;
  background-color: var(--v2-accent);
  background-image: var(--pixel-dither);
  border: 1px solid color-mix(in srgb, #000 18%, var(--v2-accent));
  box-shadow: var(--pixel-bevel-sm);
  color: var(--v2-on-accent);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: filter 160ms ease, transform 120ms ease, box-shadow 120ms ease;
  flex-shrink: 0;
}

.header-new-btn:hover {
  filter: brightness(1.06);
}

.header-new-btn:active {
  transform: translate3d(0, 1px, 0);
  box-shadow: var(--pixel-bevel-pressed);
}

.header-new-btn span {
  line-height: 1;
}

/* Memo List */
.memo-list {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
  scrollbar-gutter: stable both-edges;
  overscroll-behavior: contain;
  padding: 10px 12px 16px;
}

.memo-list::-webkit-scrollbar {
  width: 6px;
}

.memo-list::-webkit-scrollbar-track {
  background: transparent;
}

.memo-list::-webkit-scrollbar-thumb {
  background: var(--ui-hover);
  border-radius: 3px;
}

.memo-item {
  padding: 11px 12px;
  margin-bottom: 8px;
  border-radius: 13px;
  border: 1px solid var(--v2-line-soft);
  background: var(--v2-surface);
  box-shadow: inset 0 1px 0 var(--v2-specular);
  cursor: pointer;
  transition: background-color 180ms ease, border-color 180ms ease, box-shadow 180ms ease;
}

.memo-item:hover {
  background: color-mix(in srgb, var(--v2-accent) 5%, var(--v2-surface));
  border-color: color-mix(in srgb, var(--v2-accent) 32%, var(--v2-line));
  box-shadow: inset 0 1px 0 var(--v2-specular), 0 4px 12px var(--v2-shadow);
}

.memo-item.is-pinned {
  background: color-mix(in srgb, var(--v2-accent) 8%, var(--v2-surface));
  border-color: color-mix(in srgb, var(--v2-accent) 36%, var(--v2-line));
  box-shadow: inset 0 1px 0 var(--v2-specular), inset 3px 0 0 var(--v2-accent);
}

.memo-item.is-pinned:hover {
  background-color: color-mix(in srgb, var(--v2-accent) 12%, var(--v2-surface));
  border-color: color-mix(in srgb, var(--v2-accent) 48%, var(--v2-line));
}

.memo-item-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.memo-item-title {
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.38;
  color: var(--v2-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
}

.memo-item-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  opacity: 0.65;
  transition: opacity 0.16s ease;
  flex-shrink: 0;
}

.memo-item:hover .memo-item-actions,
.memo-item:focus-within .memo-item-actions,
.memo-item.is-pinned .memo-item-actions {
  opacity: 1;
}

.action-btn {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  background: transparent;
  border: 1px solid transparent;
  color: var(--v2-muted);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.action-btn:hover {
  background: var(--ui-hover);
  border-color: var(--v2-line);
  color: var(--v2-ink);
}

.pin-btn.is-pinned {
  color: var(--v2-accent);
  background: var(--v2-accent-soft);
}

.pin-btn.is-pinned:hover {
  background: color-mix(in srgb, var(--v2-accent) 20%, transparent);
  border-color: color-mix(in srgb, var(--v2-accent) 34%, var(--v2-line));
  color: var(--v2-accent);
}

.delete-btn {
  opacity: 0.45;
}

.memo-item:hover .delete-btn,
.memo-item:focus-within .delete-btn {
  opacity: 1;
}

.delete-btn:hover {
  background: color-mix(in srgb, var(--alert-color) 14%, transparent);
  border-color: color-mix(in srgb, var(--alert-color) 30%, transparent);
  color: var(--alert-color);
}

.memo-item-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 5px;
}

.memo-pinned-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10px;
  font-weight: 600;
  color: var(--v2-accent);
  background: var(--v2-accent-soft);
  padding: 2px 6px;
  border-radius: 4px;
  line-height: 1.3;
}

.memo-pinned-tag::before {
  content: '';
  width: 4px;
  height: 4px;
  background: var(--v2-accent);
  border-radius: 0;
  flex-shrink: 0;
}

.px-pin-star {
  display: block;
  image-rendering: pixelated;
}

.memo-item-time {
  font-size: 11px;
  color: var(--v2-muted);
}

.memo-item-preview {
  font-size: 12px;
  color: var(--v2-muted);
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* Empty State */
.memo-empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 28px var(--bento-inset);
  text-align: center;
}

.memo-empty-state.is-search-empty {
  padding-block: 24px;
}

/* Calm drifting pixel clouds: only when there are no memos at all */
.memo-cloud-strip {
  position: relative;
  width: 132px;
  max-width: 100%;
  height: 22px;
  margin-inline: auto;
  pointer-events: none;
}

.px-cloud {
  position: absolute;
  display: block;
  fill: color-mix(in srgb, var(--v2-secondary) 47%, rgb(var(--v2-surface-rgb)));
  filter: var(--pixel-outline);
  image-rendering: pixelated;
  image-rendering: crisp-edges;
  animation: memo-cloud-drift 54s steps(8, end) infinite alternate;
}

.px-cloud-1 {
  left: 12px;
  top: 2px;
  width: 13px;
  height: 5px;
}

.px-cloud-2 {
  left: calc(50% - 13px);
  top: 10px;
  width: 26px;
  height: 10px;
  animation-duration: 72s;
  animation-direction: alternate-reverse;
}

.px-cloud-3 {
  right: 12px;
  top: 2px;
  width: 13px;
  height: 5px;
  animation-duration: 63s;
}

@keyframes memo-cloud-drift {
  from { transform: translateX(-4px); }
  to { transform: translateX(4px); }
}

@media (prefers-reduced-motion: reduce) {
  .px-cloud {
    animation: none;
  }
}

.empty-text {
  font-size: 12px;
  line-height: var(--empty-copy-line-height);
  color: var(--v2-secondary);
}

.empty-action-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 9px 18px;
  border-radius: 8px;
  background-color: var(--v2-accent);
  background-image: var(--pixel-dither);
  border: 1px solid color-mix(in srgb, #000 18%, var(--v2-accent));
  box-shadow: var(--pixel-bevel-sm);
  color: var(--v2-on-accent);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.empty-action-btn:hover {
  filter: brightness(1.06);
}

.empty-action-btn:active {
  box-shadow: var(--pixel-bevel-pressed);
}

/* Delete Confirmation Dialog */
.delete-dialog-overlay {
  position: fixed;
  inset: 0;
  border-radius: 22px;
  overflow: clip;
  background: color-mix(in srgb, #000 24%, transparent);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.delete-dialog {
  background: var(--v2-popover);
  border: 1px solid var(--v2-line);
  border-radius: 12px;
  padding: 20px 24px;
  min-width: 280px;
  max-width: 320px;
  box-shadow: 0 16px 40px var(--v2-shadow);
}

.delete-dialog-title {
  font-size: 16px;
  font-weight: 600;
  color: var(--v2-ink);
  margin-bottom: 12px;
}

.delete-dialog-content {
  font-size: 13px;
  color: var(--v2-secondary);
  line-height: 1.5;
  margin-bottom: 20px;
}

.delete-dialog-actions {
  display: flex;
  gap: 12px;
  justify-content: flex-end;
}

.dialog-btn {
  padding: 8px 16px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
  border: 1px solid transparent;
}

.cancel-btn {
  background: var(--ui-well);
  border-color: var(--v2-muted);
  color: var(--v2-secondary);
}

.cancel-btn:hover {
  background: var(--ui-hover);
  border-color: var(--v2-muted);
  color: var(--v2-ink);
}

.confirm-btn {
  background: color-mix(in srgb, var(--v2-danger) 14%, transparent);
  border-color: color-mix(in srgb, var(--v2-danger) 32%, transparent);
  color: var(--v2-danger);
}

.confirm-btn:hover {
  background: color-mix(in srgb, var(--v2-danger) 22%, transparent);
  border-color: color-mix(in srgb, var(--v2-danger) 48%, transparent);
}
</style>
