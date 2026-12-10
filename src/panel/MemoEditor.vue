<script setup lang="ts">
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { readText } from '@tauri-apps/plugin-clipboard-manager'
import type { Memo, MemoCategory } from '../composables/useMemos'
import MemoCategoryDropdown from './MemoCategoryDropdown.vue'
import BackButton from './BackButton.vue'
import { sanitizeHtml } from '../utils/sanitizeHtml'
import { triggerPixelBurstFromEvent } from '../utils/pixelSpark'

const props = defineProps<{
  memo: Memo
  categories: MemoCategory[]
}>()

const emit = defineEmits<{
  update: [patch: Partial<Pick<Memo, 'title' | 'content' | 'categoryId' | 'isPinned'>>]
  delete: []
  back: [isEmpty: boolean]
}>()

// Local state
const localTitle = ref(props.memo.title)
const localContent = ref(props.memo.content)
const localCategoryId = ref(props.memo.categoryId)
const localIsPinned = ref(props.memo.isPinned)
const saveStatus = ref<'saved' | 'saving' | 'unsaved'>('saved')
const editorRef = ref<HTMLDivElement | null>(null)
const titleInputRef = ref<HTMLInputElement | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)
const saveTimeout = ref<number | null>(null)
const showDeleteConfirm = ref(false)
const showColorPicker = ref(false)
const showContextMenu = ref(false)
const lightboxImageSrc = ref<string | null>(null)
const contextMenuPosition = ref({ x: 0, y: 0 })
const contextMenuRef = ref<HTMLDivElement | null>(null)
const hasSelection = ref(false)

// Track active formatting states
const activeFormats = ref<{ bold: boolean; italic: boolean }>({ bold: false, italic: false })

// Track current font color
const currentColor = ref('inherit')

// Available colors
const colors = [
  { value: 'default', label: '默认字色' },
  { value: '#dc2626', label: '红色' },
  { value: '#d97706', label: '琥珀' },
  { value: '#16a34a', label: '绿色' },
  { value: '#2563eb', label: '蓝色' },
  { value: '#7c3aed', label: '紫色' },
  { value: '#db2777', label: '粉色' },
]

// Store last selection to restore after toolbar button clicks
let lastSelectionRange: Range | null = null
const ZERO_WIDTH_SPACE = '\u200B'

function isNodeInEditor(node: Node | null): boolean {
  if (!node || !editorRef.value) return false
  return editorRef.value === node || editorRef.value.contains(node)
}

function getEditorSelectionRange(selection: Selection | null = window.getSelection()): Range | null {
  if (!selection || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (!isNodeInEditor(range.commonAncestorContainer)) return null
  return range
}

function placeCaretAtEnd(node: Node) {
  const selection = window.getSelection()
  if (!selection) return

  const range = document.createRange()
  range.selectNodeContents(node)
  range.collapse(false)
  selection.removeAllRanges()
  selection.addRange(range)
}

function ensureEditorSelection(): Selection | null {
  const selection = window.getSelection()
  if (getEditorSelectionRange(selection)) return selection

  if (!restoreSelection()) {
    editorRef.value?.focus()
    if (editorRef.value) {
      placeCaretAtEnd(editorRef.value)
    }
  }
  return window.getSelection()
}

function normalizeCheckboxText(text: string): string {
  return text.replaceAll(ZERO_WIDTH_SPACE, '').trim()
}

function createCheckboxItem(): HTMLDivElement {
  const wrapper = document.createElement('div')
  wrapper.className = 'memo-checkbox-item'

  const checkbox = document.createElement('input')
  checkbox.type = 'checkbox'
  checkbox.className = 'memo-checkbox'
  checkbox.setAttribute('data-memo-checkbox', 'true')

  const textSpan = document.createElement('span')
  textSpan.className = 'memo-checkbox-text'
  textSpan.textContent = ZERO_WIDTH_SPACE

  wrapper.appendChild(checkbox)
  wrapper.appendChild(textSpan)
  return wrapper
}

// Sync local state when memo changes
watch(() => props.memo, (newMemo) => {
  localTitle.value = newMemo.title
  localContent.value = newMemo.content
  localCategoryId.value = newMemo.categoryId
  localIsPinned.value = newMemo.isPinned
}, { deep: true })

// Auto-save on changes - 10s debounce to reduce flickering
const SAVE_DEBOUNCE_MS = 10000

function scheduleSave() {
  // Don't show 'unsaved' immediately - only show after a delay if user stops typing
  if (saveTimeout.value) {
    clearTimeout(saveTimeout.value)
  }
  // Show 'unsaved' after 2 seconds of inactivity, then save after 10 seconds total
  if (saveStatus.value === 'saved') {
    saveTimeout.value = window.setTimeout(() => {
      saveStatus.value = 'unsaved'
      // Schedule actual save after additional delay
      saveTimeout.value = window.setTimeout(() => {
        doSave()
      }, SAVE_DEBOUNCE_MS - 2000)
    }, 2000)
  } else {
    // Already unsaved, just schedule the save
    saveTimeout.value = window.setTimeout(() => {
      doSave()
    }, SAVE_DEBOUNCE_MS)
  }
}

function doSave() {
  saveStatus.value = 'saving'
  emit('update', {
    title: localTitle.value,
    content: localContent.value,
    categoryId: localCategoryId.value,
    isPinned: localIsPinned.value,
  })
  // Simulate brief saving state then show saved
  setTimeout(() => {
    saveStatus.value = 'saved'
  }, 200)
}

// Title input handlers
function onTitleInput() {
  scheduleSave()
}

function onTitleKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault()
    editorRef.value?.focus()
    if (!restoreSelection() && editorRef.value) {
      placeCaretAtEnd(editorRef.value)
    }
  }
}

// Category change
function onCategoryChange() {
  scheduleSave()
}

// Pin toggle
function togglePin(event?: MouseEvent) {
  localIsPinned.value = !localIsPinned.value
  if (localIsPinned.value) triggerPixelBurstFromEvent(event, 'gold', 8)
  scheduleSave()
}

// Update active format states based on current selection
function updateActiveFormats() {
  activeFormats.value = {
    bold: document.queryCommandState('bold'),
    italic: document.queryCommandState('italic'),
  }

  // Get current font color
  const colorValue = document.queryCommandValue('foreColor')
  if (colorValue) {
    // Convert rgb() to hex if needed
    currentColor.value = rgbToHex(colorValue)
  }
}

// Convert rgb() color to hex
function rgbToHex(rgb: string): string {
  // If already hex, return as-is
  if (rgb.startsWith('#')) return rgb

  // Parse rgb(r, g, b) format
  const match = rgb.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/)
  if (match) {
    const r = parseInt(match[1], 10)
    const g = parseInt(match[2], 10)
    const b = parseInt(match[3], 10)
    return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('')
  }

  // Try rgba format
  const rgbaMatch = rgb.match(/rgba\((\d+),\s*(\d+),\s*(\d+)/)
  if (rgbaMatch) {
    const r = parseInt(rgbaMatch[1], 10)
    const g = parseInt(rgbaMatch[2], 10)
    const b = parseInt(rgbaMatch[3], 10)
    return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('')
  }

  return 'inherit'
}

// Save current selection for restoring after toolbar clicks
function saveSelection() {
  const selection = window.getSelection()
  const range = getEditorSelectionRange(selection)
  if (range) {
    lastSelectionRange = range.cloneRange()
  }
}

// Restore saved selection
function restoreSelection(): boolean {
  if (!lastSelectionRange || !editorRef.value) return false
  const commonNode = lastSelectionRange.commonAncestorContainer
  if (!document.contains(commonNode) || !isNodeInEditor(commonNode)) {
    lastSelectionRange = null
    return false
  }

  const selection = window.getSelection()
  if (!selection) return false

  try {
    selection.removeAllRanges()
    selection.addRange(lastSelectionRange)
    return true
  } catch {
    lastSelectionRange = null
    return false
  }
}

// Rich text editing commands
function execCommand(command: string, value: string | undefined = undefined) {
  ensureEditorSelection()

  // Execute command
  document.execCommand(command, false, value)

  // Update active states
  updateActiveFormats()

  onContentChange()
}

function toggleBold() {
  execCommand('bold')
}

function toggleItalic() {
  execCommand('italic')
}

function setTextColor(color: string) {
  if (color === 'default') {
    // 清除选中区域的硬编码字色，避免浅色下写入固定深色在深色模式下不可读
    execCommand('removeFormat')
    currentColor.value = 'inherit'
  } else {
    execCommand('foreColor', color)
  }
  showColorPicker.value = false
}

function insertCheckbox() {
  const selection = ensureEditorSelection()
  const range = getEditorSelectionRange(selection)
  if (!selection || !range) return

  const wrapper = createCheckboxItem()
  const textSpan = wrapper.querySelector('.memo-checkbox-text')
  if (!textSpan) return

  // Insert at cursor position
  range.deleteContents()
  range.insertNode(wrapper)

  // Move cursor inside textSpan
  placeCaretAtEnd(textSpan)
  saveSelection()

  onContentChange()
}

// Handle checkbox clicks and image lightbox zoom via event delegation
function onEditorClick(e: MouseEvent) {
  const target = e.target as HTMLElement
  if (target.tagName === 'IMG') {
    const src = (target as HTMLImageElement).getAttribute('src')
    if (src) {
      e.preventDefault()
      lightboxImageSrc.value = src
      return
    }
  }
  if (target.classList.contains('memo-checkbox')) {
    // Toggle the checked attribute for styling
    const checkbox = target as HTMLInputElement
    if (checkbox.checked) {
      checkbox.setAttribute('checked', '')
    } else {
      checkbox.removeAttribute('checked')
    }

    // Keep focus inside editor to avoid "Enter no response" after clicking checkbox
    const textSpan = checkbox.closest('.memo-checkbox-item')?.querySelector('.memo-checkbox-text')
    if (textSpan) {
      editorRef.value?.focus()
      placeCaretAtEnd(textSpan)
      saveSelection()
    }
    onContentChange()
  }
}

function insertDivider() {
  const selection = ensureEditorSelection()
  const range = getEditorSelectionRange(selection)
  if (!selection || !range) return

  // Create hr element
  const hr = document.createElement('hr')
  hr.className = 'memo-divider'

  // Create line break after
  const br = document.createElement('div')
  br.innerHTML = '<br>'

  // Insert at cursor position
  range.deleteContents()
  range.insertNode(hr)
  hr.after(br)

  // Move cursor to the new empty line
  placeCaretAtEnd(br)
  saveSelection()

  onContentChange()
}

function triggerImageUpload() {
  fileInputRef.value?.click()
}

function handleImageSelected(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return

  // Check file type
  const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp']
  if (!allowedTypes.includes(file.type)) {
    alert('仅支持 png, jpg, jpeg, gif, webp 格式的图片')
    input.value = ''
    return
  }

  insertImageFromFile(file)

  // Reset input
  input.value = ''
}

// Content change handler
function onContentChange() {
  if (editorRef.value) {
    localContent.value = editorRef.value.innerHTML
  }
  scheduleSave()
}

// Handle paste - support text, HTML, and images (screenshots)
async function onPaste(e: ClipboardEvent) {
  e.preventDefault()

  const clipboardData = e.clipboardData
  if (!clipboardData) return

  // Check for images first (screenshots)
  const items = clipboardData.items
  if (items) {
    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      if (item.type.indexOf('image') !== -1) {
        const blob = item.getAsFile()
        if (blob) {
          await insertImageFromFile(blob)
          return
        }
      }
    }
  }

  // Fall back to text/HTML paste
  const text = clipboardData.getData('text/plain') || ''
  const html = clipboardData.getData('text/html') || ''

  const safeHtml = html ? sanitizeHtml(html) : ''
  if (safeHtml) {
    document.execCommand('insertHTML', false, safeHtml)
  } else {
    document.execCommand('insertText', false, text)
  }
  onContentChange()
}

// Insert image from File/Blob
async function insertImageFromFile(file: File) {
  // Check file size (2MB limit)
  if (file.size > 2 * 1024 * 1024) {
    alert('图片大小不能超过 2MB')
    return
  }

  const reader = new FileReader()
  reader.onload = (e) => {
    const base64 = e.target?.result as string
    const imgHtml = `<img src="${base64}" class="memo-image" style="max-width: 100%; border-radius: 8px; margin: 8px 0;">`

    editorRef.value?.focus()
    document.execCommand('insertHTML', false, imgHtml)
    onContentChange()
  }
  reader.readAsDataURL(file)
}

// Delete confirmation
function handleDelete() {
  showDeleteConfirm.value = true
}

function confirmDelete() {
  showDeleteConfirm.value = false
  emit('delete')
}

function cancelDelete() {
  showDeleteConfirm.value = false
}

// Check if current editor content is empty (preserve image-only memos!)
function isContentEmpty(): boolean {
  const hasTitle = localTitle.value.trim().length > 0
  const hasImage = /<img\b/i.test(localContent.value)
  const hasContent = localContent.value.replace(/<[^>]+>/g, '').trim().length > 0
  return !hasTitle && !hasContent && !hasImage
}

// Back handler
function handleBack() {
  doSave()
  emit('back', isContentEmpty())
}

// Keyboard shortcuts
function onEditorKeydown(e: KeyboardEvent) {
  if (e.isComposing || e.keyCode === 229) return

  // Ctrl/Cmd + B for bold
  if ((e.ctrlKey || e.metaKey) && e.key === 'b') {
    e.preventDefault()
    toggleBold()
    return
  }
  // Ctrl/Cmd + I for italic
  if ((e.ctrlKey || e.metaKey) && e.key === 'i') {
    e.preventDefault()
    toggleItalic()
    return
  }
  // Ctrl/Cmd + S for save
  if ((e.ctrlKey || e.metaKey) && e.key === 's') {
    e.preventDefault()
    doSave()
    return
  }

  // Handle Enter in checkbox item - create new checkbox below
  if (e.key === 'Enter' && !e.shiftKey) {
    const selection = window.getSelection()
    const range = getEditorSelectionRange(selection)
    if (!range || !range.collapsed) return

    const node = range.startContainer
    const checkboxText = (node instanceof Element ? node : node.parentElement)?.closest('.memo-checkbox-text')
    const checkboxItem = checkboxText?.closest('.memo-checkbox-item')
    if (!checkboxText || !checkboxItem) return

    e.preventDefault()

    const hasText = normalizeCheckboxText(checkboxText.textContent || '').length > 0
    if (hasText) {
      const newWrapper = createCheckboxItem()
      const newTextSpan = newWrapper.querySelector('.memo-checkbox-text')
      checkboxItem.after(newWrapper)
      if (newTextSpan) {
        placeCaretAtEnd(newTextSpan)
      }
    } else {
      // Mainstream behavior: Enter on empty checkbox exits checklist.
      const nextLine = document.createElement('div')
      nextLine.innerHTML = '<br>'
      checkboxItem.after(nextLine)
      checkboxItem.remove()
      placeCaretAtEnd(nextLine)
    }

    saveSelection()
    onContentChange()
    return
  }

  // Handle Backspace to easily delete checkbox
  if (e.key === 'Backspace') {
    const selection = window.getSelection()
    const range = getEditorSelectionRange(selection)
    if (!selection || !range || !range.collapsed) return

    const node = range.startContainer
    const checkboxText = (node instanceof Element ? node : node.parentElement)?.closest('.memo-checkbox-text')
    const checkboxItem = checkboxText?.closest('.memo-checkbox-item')
    if (!checkboxText || !checkboxItem) return

    const textContent = normalizeCheckboxText(checkboxText.textContent || '')
    const caretAtStart = (() => {
      const startRange = document.createRange()
      startRange.selectNodeContents(checkboxText)
      startRange.collapse(true)
      return range.compareBoundaryPoints(Range.START_TO_START, startRange) === 0
    })()

    // If at start of checkbox text and text is empty, delete the checkbox
    if (caretAtStart && textContent.length === 0) {
      e.preventDefault()

      const newRange = document.createRange()
      newRange.setStartBefore(checkboxItem)
      newRange.collapse(true)

      checkboxItem.remove()

      selection.removeAllRanges()
      selection.addRange(newRange)
      saveSelection()
      onContentChange()
    }
  }
}

function closeContextMenu() {
  showContextMenu.value = false
}

function onContextMenuAction(action: () => void) {
  action()
  closeContextMenu()
}

function execCopy() {
  document.execCommand('copy', false)
}

async function execPaste() {
  if (!editorRef.value) return

  try {
    const text = await readText()
    if (text) {
      editorRef.value.focus()
      document.execCommand('insertText', false, text)
      onContentChange()
    }
  } catch {
    // 静默失败，不弹窗
  }
}

async function execPasteAsPlainText() {
  if (!editorRef.value) return

  try {
    const text = await readText()
    if (text) {
      editorRef.value.focus()
      document.execCommand('insertText', false, text)
      onContentChange()
    }
  } catch {
    // 静默失败，不弹窗
  }
}

function execSelectAll() {
  if (editorRef.value) {
    const range = document.createRange()
    range.selectNodeContents(editorRef.value)
    const selection = window.getSelection()
    if (selection) {
      selection.removeAllRanges()
      selection.addRange(range)
    }
  }
}

// Close color picker when clicking outside
function onDocumentClick(e: MouseEvent) {
  const target = e.target as HTMLElement
  if (!target.closest('.color-picker')) {
    showColorPicker.value = false
  }
  if (showContextMenu.value && !target.closest('.context-menu')) {
    closeContextMenu()
  }
}

// Handle selection change to update active formats
function onSelectionChange() {
  // Only update if editor is focused
  if (document.activeElement === editorRef.value) {
    updateActiveFormats()
  }
}

// Initialize editor content
onMounted(() => {
  if (editorRef.value) {
    editorRef.value.innerHTML = sanitizeHtml(localContent.value) || '<div><br></div>'
  }
  titleInputRef.value?.focus()
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('selectionchange', onSelectionChange)
})

// Cleanup
onBeforeUnmount(() => {
  if (saveTimeout.value) {
    clearTimeout(saveTimeout.value)
  }
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('selectionchange', onSelectionChange)
  // Final save before leaving
  doSave()
})

// Format update time display
function formatUpdateTime(timestamp: number): string {
  const date = new Date(timestamp)
  const h = date.getHours().toString().padStart(2, '0')
  const m = date.getMinutes().toString().padStart(2, '0')
  return `${h}:${m}`
}
</script>

<template>
  <div class="memo-editor">
    <!-- Top Bar -->
    <div class="editor-top-bar">
      <BackButton class="editor-back" @click="handleBack" />

      <MemoCategoryDropdown
        v-model="localCategoryId"
        :categories="categories"
        size="small"
        :showNewButton="false"
        @change="onCategoryChange"
      />

      <div class="top-bar-spacer"></div>

      <span class="save-time">{{ formatUpdateTime(props.memo.updatedAt) }}</span>

      <div class="top-bar-actions">
        <button
          class="top-bar-btn pin-btn"
          :class="{ 'is-pinned': localIsPinned }"
          @click="togglePin($event)"
          :title="localIsPinned ? '取消收藏置顶' : '收藏并置顶'"
          :aria-label="localIsPinned ? '取消收藏置顶' : '收藏并置顶'"
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            :fill="localIsPinned ? 'currentColor' : 'none'"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
          </svg>
        </button>

        <button class="top-bar-btn delete-btn" @click="handleDelete" title="删除">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
          </svg>
        </button>
      </div>
    </div>

    <!-- Title Input -->
    <div class="editor-title-area">
      <input
        ref="titleInputRef"
        v-model="localTitle"
        class="title-input"
        placeholder="输入标题..."
        @input="onTitleInput"
        @keydown="onTitleKeydown"
      />
    </div>

    <!-- Rich Text Toolbar -->
    <div class="editor-toolbar">
      <button
        class="toolbar-btn"
        :class="{ active: activeFormats.bold }"
        @click="toggleBold"
        title="粗体 (Ctrl+B)"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <path d="M6 4h8a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z"/>
          <path d="M6 12h9a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z"/>
        </svg>
      </button>

      <button
        class="toolbar-btn"
        :class="{ active: activeFormats.italic }"
        @click="toggleItalic"
        title="斜体 (Ctrl+I)"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <line x1="19" y1="4" x2="10" y2="4"/>
          <line x1="14" y1="20" x2="5" y2="20"/>
          <line x1="15" y1="4" x2="9" y2="20"/>
        </svg>
      </button>

      <div class="toolbar-divider"></div>

      <div class="color-picker" :class="{ active: showColorPicker }">
        <button
          class="toolbar-btn color-btn"
          title="文字颜色"
          @click="showColorPicker = !showColorPicker"
          :style="{ '--current-color': currentColor }"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M9 3v6M15 3v6M9 9h6M8 21h8M12 9v12"/>
          </svg>
          <span class="color-indicator" :style="{ backgroundColor: currentColor }"></span>
        </button>
        <div v-show="showColorPicker" class="color-dropdown">
          <button
            v-for="color in colors"
            :key="color.value"
            class="color-option"
            :class="{ active: color.value === 'default' ? currentColor === 'inherit' : currentColor === color.value }"
            :style="{ color: color.value === 'default' ? 'var(--v2-ink)' : color.value }"
            :title="color.label"
            @click.stop="setTextColor(color.value)"
          >
            A
          </button>
        </div>
      </div>

      <div class="toolbar-divider"></div>

      <button class="toolbar-btn" @click="insertCheckbox" title="插入复选框">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
          <path d="M9 12l2 2 4-4"/>
        </svg>
      </button>

      <button class="toolbar-btn" @click="insertDivider" title="插入分割线">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="5" y1="12" x2="19" y2="12"/>
        </svg>
      </button>

      <button class="toolbar-btn" @click="triggerImageUpload" title="插入图片">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
          <circle cx="8.5" cy="8.5" r="1.5"/>
          <polyline points="21 15 16 10 5 21"/>
        </svg>
      </button>
    </div>

    <!-- Editor Content -->
    <div class="editor-content-wrapper">
      <div
        ref="editorRef"
        class="editor-content"
        contenteditable="true"
        @input="onContentChange"
        @paste="onPaste"
        @keydown="onEditorKeydown"
        @click="onEditorClick"
        @blur="saveSelection"
        spellcheck="false"
      ></div>
    </div>

    <!-- Hidden File Input for Image Upload -->
    <input
      ref="fileInputRef"
      type="file"
      accept="image/png,image/jpeg,image/jpg,image/gif,image/webp"
      style="display: none"
      @change="handleImageSelected"
    />

    <!-- Image Lightbox Modal -->
    <Transition name="lightbox-fade">
      <div
        v-if="lightboxImageSrc"
        class="image-lightbox-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="图片大图预览"
        @click="lightboxImageSrc = null"
      >
        <div class="image-lightbox-shell" @click.stop>
          <button
            type="button"
            class="image-lightbox-close"
            title="关闭预览"
            aria-label="关闭预览"
            @click="lightboxImageSrc = null"
          >
            ✕
          </button>
          <img :src="lightboxImageSrc" alt="备忘录图片大图" class="image-lightbox-img" @click="lightboxImageSrc = null" />
        </div>
      </div>
    </Transition>

    <!-- Delete Confirmation Dialog -->
    <div v-if="showDeleteConfirm" class="delete-dialog-overlay" @click="cancelDelete">
      <div class="delete-dialog" @click.stop>
        <div class="delete-dialog-title">删除备忘录</div>
        <div class="delete-dialog-content">确定要删除这条备忘录吗？此操作无法撤销。</div>
        <div class="delete-dialog-actions">
          <button class="dialog-btn cancel-btn" @click="cancelDelete">取消</button>
          <button class="dialog-btn confirm-btn" @click="confirmDelete">删除</button>
        </div>
      </div>
    </div>

    <!-- Context Menu -->
    <div
      v-if="showContextMenu"
      ref="contextMenuRef"
      class="context-menu"
      :style="{ left: contextMenuPosition.x + 'px', top: contextMenuPosition.y + 'px' }"
      @click.stop
    >
      <div class="context-menu-group">
        <button class="context-menu-item" :disabled="!hasSelection" @click="onContextMenuAction(execCopy)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
            <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>
          </svg>
          <span>复制</span>
        </button>
        <button class="context-menu-item" @click="onContextMenuAction(execPaste)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M16 4h2a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h2"/>
            <rect x="8" y="2" width="8" height="4" rx="1" ry="1"/>
          </svg>
          <span>粘贴</span>
        </button>
        <button class="context-menu-item" @click="onContextMenuAction(execPasteAsPlainText)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
            <polyline points="14 2 14 8 20 8"/>
            <line x1="16" y1="13" x2="8" y2="13"/>
            <line x1="16" y1="17" x2="8" y2="17"/>
          </svg>
          <span>粘贴为纯文本</span>
        </button>
        <button class="context-menu-item" @click="onContextMenuAction(execSelectAll)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M4 7V4h3M4 17v3h3M20 7V4h-3M20 17v3h-3M9 9h6v6H9z"/>
          </svg>
          <span>全选</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
@reference "../styles.css";

.memo-editor {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  background: transparent;
  color: var(--v2-ink);
  overflow: hidden;
}

/* Top Bar */
.editor-top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid var(--v2-line);
  flex-shrink: 0;
  gap: 8px;
}

.top-bar-spacer {
  flex: 1;
}

.save-time {
  font-size: 11px;
  color: var(--v2-muted);
  margin-right: 8px;
  font-variant-numeric: tabular-nums;
}

.top-bar-btn {
  width: 30px;
  height: 30px;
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
}

.top-bar-btn:hover {
  background: var(--ui-hover);
  border-color: color-mix(in srgb, var(--v2-accent) 32%, var(--v2-line));
  color: var(--v2-ink);
}

.top-bar-btn:active {
  transform: translate3d(0, 1px, 0);
  box-shadow: var(--pixel-keycap-pressed);
}

.top-bar-actions {
  display: flex;
  gap: 8px;
}

.pin-btn.is-pinned {
  background: var(--v2-accent-soft);
  border-color: color-mix(in srgb, var(--v2-accent) 36%, var(--v2-line));
  color: var(--v2-accent);
}

.delete-btn:hover {
  background: color-mix(in srgb, var(--v2-danger, var(--alert-color)) 14%, transparent);
  border-color: color-mix(in srgb, var(--v2-danger, var(--alert-color)) 32%, transparent);
  color: var(--v2-danger, var(--alert-color));
}

/* Title Area */
.editor-title-area {
  display: flex;
  align-items: center;
  padding: 10px 12px 4px;
  flex-shrink: 0;
}

.title-input {
  flex: 1;
  min-width: 0;
  background: transparent;
  border: none;
  padding: 0;
  font-size: 16px;
  font-weight: 560;
  color: var(--v2-ink);
  outline: none;
  font-family: inherit;
}

.title-input::placeholder {
  color: var(--v2-muted);
}

/* Toolbar */
.editor-toolbar {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 0 12px;
  padding: 6px 0 8px;
  border-bottom: 1px solid var(--v2-line);
  flex-shrink: 0;
}

.toolbar-btn {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  background: var(--v2-surface);
  border: 1px solid var(--v2-line);
  box-shadow: var(--pixel-keycap);
  color: var(--v2-secondary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background-color 160ms ease, border-color 160ms ease, color 160ms ease, transform 120ms ease;
}

.toolbar-btn:hover {
  background: var(--ui-hover);
  border-color: color-mix(in srgb, var(--v2-accent) 32%, var(--v2-line));
  color: var(--v2-ink);
}

.toolbar-btn:active {
  transform: translate3d(0, 1px, 0);
  box-shadow: var(--pixel-keycap-pressed);
}

.toolbar-btn.active {
  background-color: var(--v2-accent);
  background-image: var(--pixel-dither);
  border-color: color-mix(in srgb, #000 18%, var(--v2-accent));
  box-shadow: var(--pixel-bevel-sm);
  color: var(--v2-on-accent);
}

.toolbar-divider {
  width: 1px;
  height: 18px;
  background: var(--ui-hover);
  margin: 0 4px;
}

/* Color Picker */
.color-picker {
  position: relative;
}

.color-dropdown {
  position: absolute;
  top: 100%;
  left: 0;
  margin-top: 4px;
  display: flex;
  gap: 4px;
  padding: 6px;
  background: var(--v2-popover);
  border: 1px solid var(--v2-line);
  border-radius: 8px;
  box-shadow: 0 8px 24px var(--v2-shadow);
  z-index: 100;
}

.color-option {
  width: 22px;
  height: 22px;
  border-radius: 4px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 600;
  transition: all 0.2s;
}

.color-option:hover {
  background: var(--ui-hover);
  border-color: var(--v2-muted);
}

.color-option.active {
  background: var(--v2-accent-soft);
  border-color: currentColor;
}

.color-picker.active .color-btn {
  background: var(--ui-hover);
  border-color: var(--v2-muted);
  color: var(--v2-ink);
}

/* Color indicator on toolbar button */
.color-btn {
  position: relative;
}

.color-indicator {
  position: absolute;
  bottom: 3px;
  left: 50%;
  transform: translateX(-50%);
  width: 14px;
  height: 3px;
  border-radius: 2px;
  transition: background-color 0.2s;
}

/* Editor Content */
.editor-content-wrapper {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  margin: 8px 12px 12px;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--v2-surface);
  border: 1px solid var(--v2-line);
  box-shadow: var(--pixel-lcd-well);
}

.editor-content-wrapper::-webkit-scrollbar {
  width: 6px;
}

.editor-content-wrapper::-webkit-scrollbar-track {
  background: transparent;
}

.editor-content-wrapper::-webkit-scrollbar-thumb {
  background: var(--ui-hover);
  border-radius: 3px;
}

.editor-content {
  min-height: 100%;
  font-size: 14px;
  line-height: 1.7;
  color: var(--v2-ink);
  outline: none;
  caret-color: var(--v2-ink);
  overflow-wrap: anywhere;
}

.editor-content :deep(:where(span, p, div, li, b, strong, em, i, u, font)) {
  background-color: transparent !important;
}

.editor-content :deep(*) {
  max-width: 100%;
}

.editor-content :deep(p) {
  margin: 0 0 12px;
}

.editor-content :deep(br) {
  display: block;
  content: "";
  margin-bottom: 12px;
}

.editor-content :deep(div) {
  margin-bottom: 4px;
}

.editor-content :deep(b),
.editor-content :deep(strong) {
  font-weight: 600;
  color: var(--v2-ink);
}

.editor-content :deep(i),
.editor-content :deep(em) {
  font-style: italic;
}

.editor-content :deep(u) {
  text-decoration: underline;
  text-decoration-color: var(--v2-muted);
}

.editor-content :deep(hr.memo-divider) {
  border: none;
  height: 1px;
  background: var(--ui-hover);
  margin: 16px 0;
}

.editor-content :deep(.memo-checkbox-item) {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 4px 0;
  min-height: 24px;
}

.editor-content :deep(.memo-checkbox) {
  width: 16px;
  height: 16px;
  border-radius: 4px;
  border: 2px solid var(--v2-line);
  background: transparent;
  cursor: pointer;
  appearance: none;
  position: relative;
  flex-shrink: 0;
}

.editor-content :deep(.memo-checkbox:checked) {
  background: var(--focus-color);
  border-color: var(--focus-color);
}

.editor-content :deep(.memo-checkbox:checked::after) {
  content: "";
  position: absolute;
  left: 4px;
  top: 1px;
  width: 4px;
  height: 8px;
  border: solid var(--v2-on-accent);
  border-width: 0 2px 2px 0;
  transform: rotate(45deg);
}

.editor-content :deep(.memo-checkbox-text) {
  color: var(--v2-ink);
  flex: 1;
  min-width: 1px;
  outline: none;
}

.editor-content :deep(.memo-checkbox-text:empty::before) {
  content: '\200B';
}

.editor-content :deep(.memo-checkbox:checked + .memo-checkbox-text) {
  text-decoration: line-through;
  color: var(--v2-muted);
}

.editor-content :deep(img.memo-image) {
  max-width: 100%;
  border-radius: 8px;
  margin: 8px 0;
  display: block;
}

.editor-content :deep(ul),
.editor-content :deep(ol) {
  margin: 8px 0;
  padding-left: 24px;
}

.editor-content :deep(li) {
  margin: 4px 0;
}

.editor-content :deep(blockquote) {
  border-left: 3px solid var(--v2-line);;
  margin: 12px 0;
  padding-left: 12px;
  color: var(--v2-secondary);
}

.editor-content :deep(pre) {
  background: var(--ui-well);
  border: 1px solid var(--v2-line);
  border-radius: 8px;
  padding: 10px 12px;
  margin: 12px 0;
  overflow-x: auto;
  font-family: 'SF Mono', Monaco, monospace;
  font-size: 12px;
}

.editor-content :deep(code) {
  background: var(--ui-hover);
  border-radius: 4px;
  padding: 2px 6px;
  font-family: 'SF Mono', Monaco, monospace;
  font-size: 12px;
}

.editor-content :deep(a) {
  color: var(--v2-accent);
  text-decoration: underline;
}

.editor-content :deep(a:hover) {
  text-decoration: underline;
}

.editor-content :deep(img) {
  cursor: zoom-in;
  transition: transform 160ms ease, box-shadow 160ms ease;
}

.editor-content :deep(img:hover) {
  transform: scale(1.01);
  box-shadow: 0 6px 18px var(--v2-shadow);
}

.image-lightbox-overlay {
  position: fixed;
  inset: 0;
  z-index: 2200;
  border-radius: 22px;
  overflow: clip;
  background: color-mix(in srgb, #000 72%, transparent);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
}

.image-lightbox-shell {
  position: relative;
  max-width: 100%;
  max-height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.image-lightbox-img {
  max-width: 100%;
  max-height: 520px;
  border-radius: 12px;
  border: 1px solid var(--v2-line);
  box-shadow: 0 20px 48px rgba(0, 0, 0, 0.45);
  object-fit: contain;
  cursor: zoom-out;
  display: block;
}

.image-lightbox-close {
  position: absolute;
  top: -10px;
  right: -10px;
  width: 28px;
  height: 28px;
  border-radius: 999px;
  border: 1px solid var(--v2-line);
  background: var(--v2-popover);
  color: var(--v2-ink);
  font-size: 13px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.35);
}

.lightbox-fade-enter-active,
.lightbox-fade-leave-active {
  transition: opacity 200ms cubic-bezier(0.22, 1, 0.36, 1), transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

.lightbox-fade-enter-from,
.lightbox-fade-leave-to {
  opacity: 0;
  transform: scale(0.96);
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
  background: color-mix(in srgb, var(--v2-danger, var(--alert-color)) 15%, transparent);
  border-color: color-mix(in srgb, var(--v2-danger, var(--alert-color)) 34%, transparent);
  color: var(--v2-danger, var(--alert-color));
}

.confirm-btn:hover {
  background: color-mix(in srgb, var(--v2-danger, var(--alert-color)) 24%, transparent);
  border-color: color-mix(in srgb, var(--v2-danger, var(--alert-color)) 48%, transparent);
}

/* Context Menu — unified with TodoPage context menu */
.context-menu {
  position: fixed;
  z-index: 2000;
  min-width: 184px;
  max-width: 240px;
  background: var(--v2-popover);
  border: 1px solid var(--v2-line);
  border-radius: 12px;
  padding: 5px;
  box-shadow: 0 12px 28px var(--v2-shadow), inset 0 1px 0 var(--v2-specular);
  font-family: var(--font-ui);
  font-size: 12.5px;
  color: var(--v2-ink);
  user-select: none;
  animation: contextMenuIn 200ms var(--liquid-ease, cubic-bezier(0.22, 1, 0.36, 1)) both;
}

@keyframes contextMenuIn {
  from {
    opacity: 0;
    transform: translate3d(0, -4px, 0);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}

.context-menu-group {
  display: flex;
  flex-direction: column;
  padding: 0;
}

.context-menu-item {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 7px 11px;
  border-radius: 7px;
  background: transparent;
  border: none;
  color: var(--v2-ink);
  font-size: 12.5px;
  line-height: 1.35;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease;
  text-align: left;
  font-family: var(--font-ui);
}

.context-menu-item:hover:not(:disabled) {
  background: var(--ui-hover);
  color: var(--v2-ink);
}

.context-menu-item:active:not(:disabled) {
  background: var(--ui-pressed);
}

.context-menu-item:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.context-menu-item.active {
  color: var(--focus-color);
}

.context-menu-item svg {
  flex-shrink: 0;
  opacity: 0.72;
}

.context-menu-item span {
  flex: 1;
  min-width: 0;
}

.context-menu-shortcut {
  font-size: 10.5px;
  color: var(--v2-muted);
  font-family: var(--font-mono);
  background: var(--ui-well);
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid var(--v2-line);
  flex-shrink: 0;
  white-space: nowrap;
}

.context-menu-divider {
  height: 1px;
  background: var(--v2-line);
  margin: 5px 6px;
}
</style>
