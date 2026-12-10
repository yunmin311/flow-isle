<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { useScreenshots, type ScreenshotRecord } from '../composables/useScreenshots'
import { formatNotifTime } from '../composables/useNotifications'
import { triggerPixelDissolveAtElement } from '../utils/pixelSpark'
const { records, enabled, error, setEnabled, copyScreenshot, removeScreenshot, clearScreenshots, loadOriginalScreenshot } = useScreenshots()
const expanded = ref(false)
const status = ref('')
const copying = ref<string | null>(null)
const clearing = ref(false)
const confirmingClear = ref(false)
const previewShot = ref<ScreenshotRecord | null>(null)
const previewSrc = ref('')
const previewLoading = ref(false)
const previewZoom = ref<number | 'fit'>('fit')
const lightboxTarget = ref<string>('body')
let previewReqId = 0
let statusTimer: number | null = null

const previewZoomLabel = computed(() => (previewZoom.value === 'fit' ? '适应' : `${Math.round(previewZoom.value * 100)}%`))

function onLightboxKeydown(event: KeyboardEvent) {
  if (!previewShot.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    closePreview()
  }
}

async function openPreview(shot: ScreenshotRecord) {
  const reqId = ++previewReqId
  lightboxTarget.value = typeof document !== 'undefined' && document.querySelector('.panel-card') ? '.panel-card' : 'body'
  previewShot.value = shot
  previewSrc.value = shot.thumbnail
  previewZoom.value = 'fit'
  previewLoading.value = true
  window.addEventListener('keydown', onLightboxKeydown, true)
  try {
    const full = await loadOriginalScreenshot(shot.id)
    if (reqId === previewReqId && previewShot.value?.id === shot.id) {
      previewSrc.value = full
    }
  } catch {
    if (reqId === previewReqId) {
      setStatus('原图加载失败，当前显示缩略图')
    }
  } finally {
    if (reqId === previewReqId) {
      previewLoading.value = false
    }
  }
}

function closePreview() {
  previewReqId++
  previewShot.value = null
  previewSrc.value = ''
  previewLoading.value = false
  previewZoom.value = 'fit'
  window.removeEventListener('keydown', onLightboxKeydown, true)
}

function togglePreviewZoom() {
  previewZoom.value = previewZoom.value === 'fit' ? 1 : 'fit'
}

function stepPreviewZoom(delta: number) {
  const base = previewZoom.value === 'fit' ? 1 : previewZoom.value
  const next = Math.min(3, Math.max(0.5, Math.round((base + delta) * 4) / 4))
  previewZoom.value = next
}

function onPreviewWheel(event: WheelEvent) {
  if (!previewShot.value) return
  if (!event.ctrlKey && previewZoom.value === 'fit') return
  if (event.ctrlKey) {
    event.preventDefault()
    stepPreviewZoom(event.deltaY < 0 ? 0.25 : -0.25)
  }
}

function clearStatusTimer() {
  if (statusTimer !== null) {
    window.clearTimeout(statusTimer)
    statusTimer = null
  }
}

function setStatus(msg: string) {
  clearStatusTimer()
  status.value = msg
  if (msg) {
    statusTimer = window.setTimeout(() => {
      status.value = ''
      statusTimer = null
    }, 2400)
  }
}

onUnmounted(() => {
  clearStatusTimer()
  window.removeEventListener('keydown', onLightboxKeydown, true)
})

async function toggleCollection(event: Event) {
  setStatus('')
  await setEnabled((event.target as HTMLInputElement).checked)
}
async function copy(id: string) {
  if (copying.value) return
  copying.value = id
  setStatus('')
  try { await copyScreenshot(id); setStatus('原图已复制，可直接粘贴') }
  catch { setStatus('复制失败，原图可能已被移除，请重新截图') }
  finally { copying.value = null }
}
async function discard(id: string) {
  setStatus('')
  try {
    if (previewShot.value?.id === id) closePreview()
    await removeScreenshot(id)
    setStatus('截图已移除')
  }
  catch { setStatus('移除失败，请重试') }
}
async function clearAll() {
  if (clearing.value) return
  clearing.value = true
  setStatus('')
  try { await clearScreenshots(); setStatus('全部截图及本机原图已清空'); expanded.value = false }
  catch { setStatus('部分截图未能清空，请重试') }
  finally { clearing.value = false; confirmingClear.value = false }
}
</script>

<template>
  <section class="screenshot-shelf" aria-label="截图">
    <div class="screenshot-heading">
      <div class="screenshot-heading-left">
        <span class="shelf-pixel-pip" :class="{ active: enabled }" aria-hidden="true"></span>
        <span class="screenshot-title" title="收集运行期间复制到剪贴板的图片（包括截图），仅保存在本机；最多 20 张，保留 7 天。不会收集启动前的图片。">截图</span>
        <span class="screenshot-count">{{ records.length }}</span>
      </div>
      <div class="screenshot-heading-actions">
        <span v-if="status" class="screenshot-status-pill" role="status">{{ status }}</span>
        <button class="clear-screenshots" :disabled="!records.length || clearing || copying !== null" @click="confirmingClear = !confirmingClear">清空全部截图</button>
      </div>
    </div>
    <div class="capture-controls">
      <label class="capture-toggle"><input class="capture-switch" type="checkbox" :checked="enabled" aria-describedby="screenshot-capture-scope" @change="toggleCollection"><span>自动收集</span></label>
      <span id="screenshot-capture-scope" class="capture-scope">默认开启 · 包含普通图片 · 仅本机保存</span>
    </div>
    <Transition name="shelf-dismiss" @before-leave="el => triggerPixelDissolveAtElement(el, 'accent')">
    <div v-if="confirmingClear" class="clear-confirmation" role="group" aria-label="确认清空截图">
      <span>移除全部 {{ records.length }} 张截图及本机原图？</span>
      <div class="clear-confirmation-actions">
        <button class="confirm-danger" :disabled="clearing || copying !== null" @click="clearAll">{{ clearing ? '清空中…' : '确认清空' }}</button>
        <button :disabled="clearing" @click="confirmingClear = false">取消</button>
      </div>
    </div>
    </Transition>
    <TransitionGroup v-if="records.length" name="shot-card" tag="div" class="screenshot-grid" @before-leave="el => triggerPixelDissolveAtElement(el, 'accent')">
      <article v-for="shot in (expanded ? records : records.slice(0, 2))" :key="shot.id" class="screenshot-card">
        <button class="screenshot-preview" :aria-label="`查看 ${formatNotifTime(shot.time)} 的截图大图`" :disabled="clearing" title="点击查看大图" @click="openPreview(shot)">
          <img :src="shot.thumbnail" alt="截图缩略图" loading="lazy">
        </button>
        <div class="screenshot-meta"><time>{{ formatNotifTime(shot.time) }}</time><span>{{ shot.width }} × {{ shot.height }}</span></div>
        <div class="screenshot-actions">
          <button :disabled="clearing || copying !== null" @click="copy(shot.id)">{{ copying === shot.id ? '复制中…' : '复制原图' }}</button>
          <button :disabled="clearing" @click="openPreview(shot)">大图</button>
          <button :disabled="clearing || copying !== null" @click="discard(shot.id)">移除</button>
        </div>
      </article>
    </TransitionGroup>
    <p v-else class="screenshot-empty">{{ enabled ? '截图复制后会显示在这里，也支持普通图片' : '已暂停收集剪贴板图片' }}</p>
    <button v-if="records.length > 2" class="screenshot-more" @click="expanded = !expanded">{{ expanded ? '收起' : `查看其余 ${records.length - 2} 张` }}</button>
    <p v-if="error" class="screenshot-error" role="alert">{{ error }}</p>

    <Teleport :to="lightboxTarget">
      <Transition name="lightbox-fade">
        <div
          v-if="previewShot"
          class="shot-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="截图大图预览"
          @click.self="closePreview"
        >
          <div class="shot-lightbox-bar">
            <div class="shot-lightbox-meta">
              <span class="shot-lightbox-dim">{{ previewShot.width }} × {{ previewShot.height }}</span>
              <span v-if="previewLoading" class="shot-lightbox-loading">加载原图中…</span>
              <time v-else class="shot-lightbox-time">{{ formatNotifTime(previewShot.time) }}</time>
            </div>
            <div class="shot-lightbox-tools">
              <button type="button" class="lb-btn" title="缩小" @click="stepPreviewZoom(-0.25)">−</button>
              <button type="button" class="lb-btn lb-zoom-pill" title="切换适应/100%" @click="togglePreviewZoom">{{ previewZoomLabel }}</button>
              <button type="button" class="lb-btn" title="放大" @click="stepPreviewZoom(0.25)">+</button>
              <button
                type="button"
                class="lb-btn lb-primary"
                :disabled="copying !== null"
                @click="copy(previewShot.id)"
              >
                {{ copying === previewShot.id ? '复制中…' : '复制原图' }}
              </button>
              <button type="button" class="lb-btn" aria-label="关闭预览" @click="closePreview">关闭</button>
            </div>
          </div>
          <div class="shot-lightbox-stage" :class="{ 'is-zoomed': previewZoom !== 'fit' }" @click.self="closePreview" @wheel="onPreviewWheel">
            <img
              :src="previewSrc"
              :alt="`${previewShot.width} × ${previewShot.height} 截图大图`"
              class="shot-lightbox-img"
              :class="{ 'is-fit': previewZoom === 'fit' }"
              :style="previewZoom === 'fit' ? undefined : { width: `${Math.round(previewShot.width * previewZoom)}px`, height: `${Math.round(previewShot.height * previewZoom)}px` }"
              @dblclick="togglePreviewZoom"
            >
          </div>
        </div>
      </Transition>
    </Teleport>
  </section>
</template>

<style scoped>
.screenshot-shelf {
  margin-bottom: 14px;
  padding: 11px 12px;
  border-radius: 12px;
  background: var(--v2-surface);
  border: 1px solid var(--v2-line);
  box-shadow: inset 0 1px 0 var(--v2-specular);
  color: var(--v2-ink);
  font-size: 12px;
}
.screenshot-heading, .screenshot-meta, .screenshot-actions { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.screenshot-heading { margin-bottom: 8px; flex-wrap: wrap; gap: 6px; }
.screenshot-heading-left, .screenshot-heading-actions { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
.shelf-pixel-pip {
  width: 6px;
  height: 6px;
  border-radius: 1px;
  background: var(--v2-muted);
  opacity: 0.45;
  flex-shrink: 0;
  transition: background 180ms ease, opacity 180ms ease;
}
.shelf-pixel-pip.active {
  background: var(--v2-accent);
  opacity: 1;
}
.screenshot-heading-actions { flex-wrap: wrap; justify-content: flex-end; }
.screenshot-title { font-size: 13px; font-weight: 600; color: var(--v2-ink); }
.screenshot-count {
  padding: 1px 6px;
  border-radius: 6px;
  background: var(--ui-well);
  font-size: 10.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--v2-secondary);
}
.screenshot-status-pill {
  padding: 2px 7px;
  border-radius: 6px;
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
  font-size: 10.5px;
  font-weight: 500;
  line-height: 1.3;
}
.capture-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px 10px;
  padding: 7px 9px;
  border-radius: 8px;
  background: var(--ui-well);
}
.capture-toggle { display: inline-flex; align-items: center; gap: 7px; color: var(--v2-ink); font-weight: 500; cursor: pointer; }
.capture-switch {
  appearance: none;
  -webkit-appearance: none;
  position: relative;
  width: 30px;
  height: 18px;
  margin: 0;
  border-radius: 6px;
  border: 1px solid var(--v2-line);
  background: color-mix(in srgb, var(--v2-ink) 8%, transparent);
  box-shadow: none;
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 180ms ease, border-color 180ms ease;
}
.capture-switch::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 12px;
  height: 12px;
  border-radius: 3px;
  background-color: var(--v2-surface);
  background-image: var(--pixel-dither);
  border: 1px solid var(--v2-line);
  box-shadow: var(--pixel-keycap);
  transition: transform 200ms cubic-bezier(0.22, 1.08, 0.36, 1), background-color 160ms ease;
}
.capture-switch:checked {
  background-color: var(--v2-accent);
  background-image: var(--pixel-dither);
  border-color: color-mix(in srgb, #000 16%, var(--v2-accent));
  box-shadow: inset 0 1px 2px color-mix(in srgb, #000 20%, transparent);
}
.capture-switch:checked::after {
  transform: translate3d(12px, 0, 0);
  background-color: var(--v2-on-accent);
  border-color: color-mix(in srgb, #000 12%, transparent);
}
.capture-scope { font-size: 10.5px; color: var(--v2-muted); }
.clear-screenshots {
  padding: 3px 8px;
  border-radius: 7px;
  border: 1px solid var(--v2-line);
  background: var(--ui-well);
  color: var(--v2-secondary);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
  transition: background 140ms ease, color 140ms ease, border-color 140ms ease, transform 140ms cubic-bezier(0.34, 1.56, 0.64, 1);
}
.clear-screenshots:hover:not(:disabled) {
  background: var(--ui-hover);
  color: var(--v2-ink);
  border-color: var(--v2-accent);
}
.clear-screenshots:active:not(:disabled) { transform: scale(0.97); }
.clear-screenshots:disabled { opacity: 0.38; cursor: default; }
.clear-confirmation {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  padding: 8px 10px;
  margin-top: 8px;
  border-radius: 8px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line);
  font-size: 11px;
}
.clear-confirmation-actions { display: inline-flex; gap: 6px; }
.clear-confirmation button {
  padding: 3px 9px;
  border-radius: 6px;
  border: 1px solid var(--v2-line);
  background: var(--v2-surface);
  color: var(--v2-secondary);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.clear-confirmation button.confirm-danger {
  border-color: color-mix(in srgb, var(--alert-color) 36%, transparent);
  background: color-mix(in srgb, var(--alert-color) 12%, transparent);
  color: var(--alert-color);
}
.screenshot-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-top: 9px; }
.screenshot-card {
  min-width: 0;
  padding: 7px;
  border-radius: 10px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line);
  transition: transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1), border-color 140ms ease;
}
.screenshot-card:hover { transform: translate3d(0, -1px, 0); border-color: color-mix(in srgb, var(--v2-accent) 34%, var(--v2-line)); }
.screenshot-preview { width: 100%; height: 90px; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 7px; padding: 4px; background: var(--v2-surface); cursor: zoom-in; }
.screenshot-preview img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 4px; }
.screenshot-meta { margin: 6px 0; font-size: 10.5px; color: var(--v2-muted); flex-wrap: wrap; gap: 2px; }
.screenshot-actions button, .screenshot-more { border: 0; background: transparent; color: var(--v2-secondary); font: inherit; cursor: pointer; padding: 3px 0; }
.screenshot-actions button:first-child { color: var(--v2-accent); font-weight: 500; }
.screenshot-more {
  width: 100%;
  margin-top: 8px;
  padding: 5px 8px;
  border-radius: 7px;
  background: var(--ui-well);
  font-size: 11px;
}
.screenshot-empty {
  margin: 8px 0 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--ui-well);
  border: 1px dashed var(--v2-line);
  font-size: 11px;
  color: var(--v2-muted);
  text-align: center;
  line-height: 1.5;
}
.screenshot-error { font-size: 11px; color: var(--alert-color); line-height: 1.5; margin: 8px 0 0; }
button:disabled:not(.clear-screenshots) { opacity: .5; cursor: wait; }
button:focus-visible, .capture-switch:focus-visible { outline: 2px solid var(--v2-accent); outline-offset: 2px; }

.shelf-dismiss-leave-active {
  transition: opacity 140ms steps(3, end), max-height 180ms steps(4, end);
  max-height: 120px;
  overflow: hidden;
}
.shelf-dismiss-leave-to {
  opacity: 0;
  max-height: 0;
}

.shot-card-leave-active {
  transition: opacity 150ms steps(3, end);
}
.shot-card-leave-to {
  opacity: 0;
}
.shot-card-move {
  transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

.shot-lightbox {
  position: absolute;
  inset: 0;
  z-index: 60;
  display: flex;
  flex-direction: column;
  background: color-mix(in srgb, var(--v2-popover) 94%, transparent);
  border-radius: inherit;
  overflow: hidden;
}

.shot-lightbox-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 9px 12px;
  border-bottom: 1px solid var(--v2-line);
  background: var(--v2-surface);
  flex-shrink: 0;
}

.shot-lightbox-meta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 11px;
  color: var(--v2-secondary);
}

.shot-lightbox-dim {
  font-family: var(--font-mono);
  font-weight: 600;
  color: var(--v2-ink);
  font-variant-numeric: tabular-nums;
}

.shot-lightbox-loading {
  color: var(--v2-accent);
  font-size: 10.5px;
}

.shot-lightbox-time {
  color: var(--v2-muted);
  font-size: 10.5px;
}

.shot-lightbox-tools {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.lb-btn {
  padding: 3px 7px;
  min-height: 24px;
  border-radius: 6px;
  border: 1px solid var(--v2-line);
  background: var(--ui-well);
  color: var(--v2-ink);
  font-family: var(--font-ui);
  font-size: 11px;
  font-weight: 550;
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
}

.lb-btn:hover:not(:disabled) {
  background: var(--ui-hover);
  border-color: color-mix(in srgb, var(--v2-accent) 36%, var(--v2-line));
}

.lb-zoom-pill {
  min-width: 42px;
  font-variant-numeric: tabular-nums;
}

.lb-primary {
  background: var(--v2-accent-soft);
  border-color: color-mix(in srgb, var(--v2-accent) 36%, transparent);
  color: var(--v2-accent);
  font-weight: 650;
}

.lb-primary:hover:not(:disabled) {
  background: var(--v2-accent);
  color: var(--v2-on-accent);
}

.shot-lightbox-stage {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  overflow: auto;
  overscroll-behavior: contain;
}

.shot-lightbox-stage.is-zoomed {
  align-items: flex-start;
  justify-content: flex-start;
}

.shot-lightbox-img {
  display: block;
  border-radius: 8px;
  border: 1px solid var(--v2-line);
  background: var(--v2-surface);
  cursor: zoom-in;
  flex-shrink: 0;
}

.shot-lightbox-img.is-fit {
  max-width: 100%;
  max-height: 100%;
  width: auto;
  height: auto;
  object-fit: contain;
}

.shot-lightbox-stage.is-zoomed .shot-lightbox-img {
  cursor: zoom-out;
}

.lightbox-fade-enter-active,
.lightbox-fade-leave-active {
  transition: opacity 160ms ease;
}

.lightbox-fade-enter-from,
.lightbox-fade-leave-to {
  opacity: 0;
}
</style>
