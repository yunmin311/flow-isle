<script setup lang="ts">
import { computed, ref, watch, onDeactivated } from 'vue'
import { useRadio, type StationCategory, type RadioStation } from '../composables/useRadio'
import { triggerPixelBurstFromEvent } from '../utils/pixelSpark'
import BackButton from './BackButton.vue'
import StatNumber from '../components/StatNumber.vue'
import PixelSceneStrip, { type PixelSceneVariant } from '../components/PixelSceneStrip.vue'
import { useSettings } from '../composables/useSettings'

const { resolvedColorMode } = useSettings()

const emit = defineEmits<{ back: [] }>()

const {
  stations, currentStation, playing, loading, error, clearError, volume,
  currentTime, duration, seekable, progress, seekTo,
  toggle, switchStation, setVolume,
  importFromUrl, importFromFile, removeCustomStation, renameCustomStation,
} = useRadio()

onDeactivated(() => {
  clearError()
  importMsg.value = null
})

const SHORT_CATEGORY_LABELS: Record<StationCategory, string> = {
  focus: '专注',
  ambient: '氛围',
  lofi: 'Lo-Fi',
  jazz: '爵士',
  custom: '导入',
}

const CATEGORY_ORDER: StationCategory[] = ['focus', 'ambient', 'lofi', 'jazz', 'custom']

const activeCategory = ref<StationCategory>(currentStation.value?.category ?? 'focus')
const showImportDrawer = ref(false)

watch(currentStation, (station) => {
  if (station && station.category !== activeCategory.value) {
    activeCategory.value = station.category
  }
})

const customCount = computed(() => stations.value.filter(s => s.category === 'custom').length)

const categoryTabs = computed(() =>
  CATEGORY_ORDER.map(id => ({
    id,
    label: SHORT_CATEGORY_LABELS[id],
    count: stations.value.filter(s => s.category === id).length,
  })),
)

const activeCategoryStations = computed(() =>
  stations.value.filter(s => s.category === activeCategory.value),
)

const radioSceneVariant = computed<PixelSceneVariant>(() => {
  const haystack = (
    (currentStation.value?.category ?? '')
    + ' '
    + (currentStation.value?.name ?? '')
    + ' '
    + activeCategory.value
  ).toLowerCase()
  if (/rain|noise|storm|ocean|wave|water|雨|白噪|海|雷|风/.test(haystack)) return 'rain'
  if (/lofi|lo-fi|jazz|night|city|synth|chill|爵士|夜|城|电音|蒸汽/.test(haystack)) return 'city'
  return 'meadow'
})

function stepStation(delta: -1 | 1) {
  const list = stations.value
  if (!list.length) return
  const idx = currentStation.value
    ? list.findIndex(s => s.id === currentStation.value?.id)
    : -1
  const nextIdx = idx < 0
    ? (delta > 0 ? 0 : list.length - 1)
    : (idx + delta + list.length) % list.length
  const target = list[nextIdx]
  if (target) {
    activeCategory.value = target.category
    switchStation(target.id)
  }
}

const isLocalMedia = computed(() => {
  const station = currentStation.value
  if (!station) return false
  return station.streamUrl === '__LOCAL__'
    || station.streamUrl === '__RESOLVE__'
    || /\.(mp3|m4a|aac|ogg|opus|wav|flac)(\?|#|$)/i.test(station.streamUrl)
})

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`
}

const progressTrack = ref<HTMLElement | null>(null)
const dragging = ref(false)

function ratioFromEvent(event: PointerEvent): number {
  const el = progressTrack.value
  if (!el) return 0
  const rect = el.getBoundingClientRect()
  if (rect.width <= 0) return 0
  return Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width))
}

function onSeekDown(event: PointerEvent) {
  if (!seekable.value) return
  dragging.value = true
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  seekTo(ratioFromEvent(event) * duration.value)
}

function onSeekMove(event: PointerEvent) {
  if (!dragging.value) return
  seekTo(ratioFromEvent(event) * duration.value)
}

function onSeekUp(event: PointerEvent) {
  if (!dragging.value) return
  dragging.value = false
  const el = event.currentTarget as HTMLElement
  if (el.hasPointerCapture(event.pointerId)) el.releasePointerCapture(event.pointerId)
}

const renamingId = ref('')
const renamingValue = ref('')

function startRename(station: RadioStation, event: Event) {
  event.stopPropagation()
  renamingId.value = station.id
  renamingValue.value = station.name
}

function commitRename(station: RadioStation) {
  if (renamingId.value === station.id) {
    const name = renamingValue.value.trim()
    if (name && name !== station.name) renameCustomStation(station.id, name)
    renamingId.value = ''
  }
}

// ---- 导入外部歌单 / 视频链接（只播音频） ----

const importUrl = ref('')
const importing = ref(false)
const importMsg = ref<string | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)

async function doImportUrl() {
  const url = importUrl.value.trim()
  if (!url || importing.value) return
  importing.value = true
  importMsg.value = null
  try {
    const n = await importFromUrl(url)
    importMsg.value = `已导入 ${n} 个条目`
    importUrl.value = ''
    activeCategory.value = 'custom'
  } catch (e) {
    importMsg.value = typeof e === 'string' ? e : (e as Error).message || '导入失败'
  } finally {
    importing.value = false
  }
}

async function doImportFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || importing.value) return
  importing.value = true
  importMsg.value = null
  try {
    const n = await importFromFile(file)
    importMsg.value = `已导入 ${n} 个条目`
    activeCategory.value = 'custom'
  } catch (e) {
    importMsg.value = typeof e === 'string' ? e : (e as Error).message || '导入失败'
  } finally {
    importing.value = false
  }
}

function removeStation(id: string, event: Event) {
  event.stopPropagation()
  removeCustomStation(id)
}

const SPECTRUM_BARS = [42, 76, 58, 92, 66, 84, 52, 96, 70, 82, 48, 64]
</script>

<template>
  <div class="radio-page">
    <!-- Slim Top Bar -->
    <div class="radio-top-bar">
      <BackButton @click="emit('back')" />
      <span class="radio-heading">专注电台</span>
      <div class="tuner-steppers" role="group" aria-label="快速切台">
        <button type="button" class="step-btn" title="上一台" aria-label="上一台" @click="stepStation(-1)">
          <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <rect x="2.5" y="3.5" width="1.8" height="9" rx="0.9" />
            <path d="M12.8 3.7a.8.8 0 0 0-1.22-.68L5.3 7.32a.8.8 0 0 0 0 1.36l6.28 4.3a.8.8 0 0 0 1.22-.68V3.7z" />
          </svg>
        </button>
        <button type="button" class="step-btn" title="下一台" aria-label="下一台" @click="stepStation(1)">
          <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M3.2 3.7a.8.8 0 0 1 1.22-.68l6.28 4.3a.8.8 0 0 1 0 1.36l-6.28 4.3A.8.8 0 0 1 3.2 12.3V3.7z" />
            <rect x="11.7" y="3.5" width="1.8" height="9" rx="0.9" />
          </svg>
        </button>
      </div>
      <button
        type="button"
        class="import-toggle-btn"
        :class="{ active: showImportDrawer }"
        @click="showImportDrawer = !showImportDrawer"
      >
        {{ showImportDrawer ? '收起' : '+ 导入' }}
      </button>
    </div>

    <!-- Collapsible Import Bar -->
    <Transition name="drawer-pop">
      <div v-if="showImportDrawer" class="import-bar">
        <input
          v-model="importUrl"
          class="import-input"
          type="text"
          placeholder="粘贴音频直链 / M3U / B站·YouTube 链接…"
          :disabled="importing"
          @keydown.enter="doImportUrl"
        />
        <button type="button" class="import-btn" :disabled="importing || !importUrl.trim()" @click="doImportUrl">
          {{ importing ? '解析中' : '导入' }}
        </button>
        <button type="button" class="import-btn ghost" :disabled="importing" @click="fileInput?.click()">文件</button>
        <input ref="fileInput" type="file" accept=".m3u,.m3u8,.pls,.txt" hidden @change="doImportFile" />
        <div v-if="importMsg" class="import-msg">{{ importMsg }}</div>
      </div>
    </Transition>

    <!-- Restored Custom Top Player (Fixed) -->
    <div class="now-playing">
      <section class="radio-content" :class="{ 'is-playing': playing, 'is-loading': loading }" aria-label="专注电台播放器">
        <div class="radio-eyebrow">
          <span class="bento-label">{{ playing ? '正在播放' : loading ? '连接中…' : '专注电台' }}</span>
          <span v-if="currentStation" class="radio-mode-chip">{{ isLocalMedia ? '音频' : 'LIVE' }}</span>
        </div>
        <div class="station-info">
          <div class="station-name">{{ currentStation?.name ?? '选择一个电台' }}</div>
          <div class="station-desc">{{ currentStation?.description ?? '让音乐陪伴你的专注时光' }}</div>
        </div>
        <div class="player-controls">
          <button
            class="play-btn"
            :class="{ 'is-playing': playing }"
            :disabled="!currentStation"
            @click="!playing && triggerPixelBurstFromEvent($event, 'accent', 7); toggle()"
          >
            <svg v-if="loading" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="7" cy="12" r="1.8" opacity="0.35" />
              <circle cx="12" cy="12" r="1.8" opacity="0.65" />
              <circle cx="17" cy="12" r="1.8" />
            </svg>
            <svg v-else-if="playing" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <rect x="7" y="5" width="3.5" height="14" rx="1" />
              <rect x="13.5" y="5" width="3.5" height="14" rx="1" />
            </svg>
            <svg v-else viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M8 5.4v13.2a1 1 0 0 0 1.5.86l10.6-6.6a1 1 0 0 0 0-1.72L9.5 4.54A1 1 0 0 0 8 5.4Z" />
            </svg>
          </button>
          <div class="volume-row">
            <svg class="vol-icon" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">
              <path d="M2.25 6h2.75l3.25-2.75v9.5L5 10H2.25V6z" />
              <template v-if="volume === 0">
                <path d="M11 6l3 4M14 6l-3 4" />
              </template>
              <template v-else>
                <path d="M11 6.25a2.6 2.6 0 0 1 0 3.5" />
                <path v-if="volume > 45" d="M13 4.25a5.2 5.2 0 0 1 0 7.5" />
              </template>
            </svg>
            <input
              type="range"
              class="volume-slider"
              min="0"
              max="100"
              :value="volume"
              :style="{ '--volume': `${volume}%` }"
              aria-label="电台音量"
              @input="setVolume(Number(($event.target as HTMLInputElement).value))"
            />
            <span class="vol-value"><StatNumber :value="volume" :size="16" inline /></span>
          </div>
        </div>
        <div v-if="currentStation" class="timeline">
          <template v-if="isLocalMedia">
            <span class="time-label"><StatNumber :value="formatTime(currentTime)" :size="16" inline /></span>
            <div
              ref="progressTrack"
              class="progress-track"
              :class="{ disabled: !seekable, dragging }"
              @pointerdown="onSeekDown"
              @pointermove="onSeekMove"
              @pointerup="onSeekUp"
              @pointercancel="onSeekUp"
            >
              <div class="progress-fill bayer-progress-fill" :style="{ width: `${progress * 100}%` }"></div>
              <div class="progress-thumb" :style="{ left: `${progress * 100}%` }"></div>
            </div>
            <span class="time-label"><StatNumber :value="formatTime(duration)" :size="16" inline /></span>
          </template>
          <template v-else>
            <span class="live-badge">LIVE</span>
            <span class="live-divider" aria-hidden="true"></span>
            <span class="live-hint">直播流 · 不可拖动</span>
          </template>
        </div>
        <div class="radio-deck-screen" :class="{ active: playing, loading }" aria-hidden="true">
          <PixelSceneStrip
            :variant="radioSceneVariant"
            :is-dark="resolvedColorMode === 'dark'"
            :active="playing"
            :height="42"
            frameless
            class="deck-scene-bg"
          />
          <div class="spectrum-bars">
            <span
              v-for="(peak, idx) in SPECTRUM_BARS"
              :key="idx"
              class="spectrum-bar"
              :style="{ '--peak': `${peak}%`, '--delay': `${(idx % 6) * 0.11}s` }"
            ></span>
          </div>
          <div class="deck-readout">
            <span class="deck-tag">{{ isLocalMedia ? 'DECK' : 'FM' }}</span>
            <span class="deck-state">{{ loading ? 'LOAD' : playing ? 'PLAY' : 'IDLE' }}</span>
          </div>
        </div>
        <div v-if="error" class="error-msg" role="alert">
          <span class="error-text">{{ error }}</span>
          <button type="button" class="error-dismiss" aria-label="关闭错误提示" title="关闭" @click="clearError">×</button>
        </div>
      </section>
    </div>

    <!-- Compact Single-Screen Category Switcher (No Endless List!) -->
    <div class="channel-tabs" role="tablist" aria-label="电台频段">
      <button
        v-for="tab in categoryTabs"
        :key="tab.id"
        type="button"
        role="tab"
        class="channel-tab"
        :class="{ active: activeCategory === tab.id }"
        :aria-selected="activeCategory === tab.id"
        @click="activeCategory = tab.id"
      >
        <span>{{ tab.label }}</span>
        <span v-if="tab.id === 'custom' && customCount > 0" class="tab-badge">{{ customCount }}</span>
      </button>
    </div>

    <!-- Focused Channel Deck (2-4 stations per tab — zero clutter) -->
    <div class="station-list-wrapper">
      <div v-if="activeCategoryStations.length > 0" class="station-list">
        <button
          v-for="station in activeCategoryStations"
          :key="station.id"
          type="button"
          class="station-item"
          :class="{ active: currentStation?.id === station.id }"
          @click="switchStation(station.id)"
        >
          <div class="item-icon">
            <svg v-if="station.icon === 'code'" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter">
              <polyline points="5.5 4.5 2.25 8 5.5 11.5" />
              <polyline points="10.5 4.5 13.75 8 10.5 11.5" />
              <line x1="9" y1="3.75" x2="7" y2="12.25" />
            </svg>
            <svg v-else-if="station.icon === 'wave'" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square">
              <line x1="3.25" y1="9.5" x2="3.25" y2="13" opacity="0.75" />
              <line x1="6.5" y1="6" x2="6.5" y2="13" />
              <line x1="9.75" y1="3" x2="9.75" y2="13" />
              <line x1="13" y1="7.5" x2="13" y2="13" opacity="0.8" />
            </svg>
            <svg v-else-if="station.icon === 'drone'" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45">
              <circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" />
              <circle cx="8" cy="8" r="3.8" opacity="0.75" />
              <circle cx="8" cy="8" r="6.2" opacity="0.38" />
            </svg>
            <svg v-else-if="station.icon === 'planet'" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">
              <circle cx="8" cy="8" r="3.6" />
              <ellipse cx="8" cy="8" rx="6.6" ry="2.1" transform="rotate(-22 8 8)" opacity="0.75" />
            </svg>
            <svg v-else-if="station.icon === 'star'" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="miter">
              <path d="M8 2l1.6 4.4L14 8l-4.4 1.6L8 14l-1.6-4.4L2 8l4.4-1.6Z" />
            </svg>
            <svg v-else-if="station.icon === 'pill'" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55">
              <rect x="2.25" y="5" width="11.5" height="6" rx="3" />
              <line x1="8" y1="5" x2="8" y2="11" />
            </svg>
            <svg v-else-if="station.icon === 'coffee'" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="square">
              <path d="M3 5.5h7.5v4.75a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5.5z" />
              <path d="M10.5 6.75h1.75a1.5 1.5 0 0 1 0 3H10.5" />
              <path d="M5.25 2.75v1M8.25 2.75v1" opacity="0.7" />
            </svg>
            <svg v-else-if="station.icon === 'jazz'" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="square">
              <path d="M6 11.75V4l7-1.25v7.5" />
              <circle cx="4.75" cy="11.75" r="1.5" />
              <circle cx="11.75" cy="10.25" r="1.5" />
            </svg>
            <svg v-else-if="station.icon === 'spy'" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square">
              <circle cx="7" cy="7" r="4.25" />
              <line x1="10.25" y1="10.25" x2="13.75" y2="13.75" />
            </svg>
            <svg v-else-if="station.icon === 'hacker'" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter">
              <rect x="2" y="3" width="12" height="8.75" rx="1" />
              <polyline points="4.5 6 6.5 7.5 4.5 9" />
              <line x1="8" y1="9" x2="11" y2="9" />
              <line x1="5.5" y1="13.5" x2="10.5" y2="13.5" />
            </svg>
            <svg v-else-if="station.icon === 'link'" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="square">
              <path d="M6.75 10.5H4.75a2.5 2.5 0 0 1 0-5h2" />
              <path d="M9.25 5.5h2a2.5 2.5 0 0 1 0 5h-2" />
              <line x1="5.75" y1="8" x2="10.25" y2="8" />
            </svg>
            <svg v-else viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="square">
              <path d="M2.25 4a1.25 1.25 0 0 1 1.25-1.25h3l1.5 1.5h4.5a1.25 1.25 0 0 1 1.25 1.25v6.25a1.25 1.25 0 0 1-1.25 1.25h-9a1.25 1.25 0 0 1-1.25-1.25V4z" />
            </svg>
            <div v-if="currentStation?.id === station.id && playing" class="playing-indicator">
              <span /><span /><span />
            </div>
          </div>

          <div class="item-content">
            <div class="item-header">
              <input
                v-if="station.category === 'custom' && renamingId === station.id"
                v-model="renamingValue"
                class="rename-input"
                @click.stop
                @keydown.enter.stop="commitRename(station)"
                @keydown.escape.stop="renamingId = ''"
                @blur="commitRename(station)"
              />
              <div
                v-else
                class="item-name"
                :style="station.category === 'custom' ? 'cursor: text' : ''"
                @dblclick="station.category === 'custom' && startRename(station, $event)"
              >
                {{ station.name }}
              </div>
              <span v-if="station.keyword" class="tag">{{ station.keyword }}</span>
            </div>
            <div class="item-desc">{{ station.description }}</div>
          </div>

          <div v-if="station.category === 'custom' && renamingId !== station.id" class="custom-actions">
            <button
              type="button"
              class="item-rename"
              title="重命名（双击名称也可）"
              @click="startRename(station, $event)"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
            </button>
            <button
              type="button"
              class="item-remove"
              title="删除"
              @click="removeStation(station.id, $event)"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        </button>
      </div>

      <!-- Empty Custom Tab CTA -->
      <div v-else class="custom-empty">
        <p class="custom-empty-title">还没有导入外部音频或歌单</p>
        <p class="custom-empty-sub">支持音频直链、M3U/PLS 歌单，以及 B 站 / YouTube 音频提取</p>
        <button type="button" class="custom-empty-btn" @click="showImportDrawer = true">+ 立即导入</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
@reference "../styles.css";

.radio-page {
  flex: 1 1 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 12px 10px;
  min-height: 0;
  overflow: hidden;
  position: relative;
  color: var(--v2-ink);
  font-family: var(--font-ui);
}

.radio-top-bar {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-shrink: 0;
}

.radio-heading {
  flex: 1;
  font-size: 13px;
  font-weight: 650;
  color: var(--v2-ink);
}

.tuner-steppers {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 28px;
  padding: 2px;
  border-radius: 9px;
  border: 1px solid var(--v2-line);
  background: var(--v2-surface);
  box-shadow: inset 0 1px 0 var(--v2-specular);
  box-sizing: border-box;
}

.step-btn {
  width: 24px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--v2-secondary);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background-color 140ms ease, color 140ms ease, transform 100ms ease;
}

.step-btn:hover {
  background: var(--ui-hover);
  color: var(--v2-ink);
}

.step-btn:active {
  transform: scale(0.92);
}

.import-toggle-btn {
  height: 28px;
  padding: 0 10px;
  border-radius: 9px;
  border: 1px solid var(--v2-line);
  background: var(--v2-surface);
  box-shadow: inset 0 1px 0 var(--v2-specular);
  color: var(--v2-secondary);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 550;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
}

.import-toggle-btn:hover,
.import-toggle-btn.active {
  background: var(--v2-accent-soft);
  border-color: color-mix(in srgb, var(--v2-accent) 32%, transparent);
  color: var(--v2-accent);
}

/* Collapsible Import Bar */
.import-bar {
  padding: 7px 8px;
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  align-items: center;
  border-radius: 13px;
  background: var(--v2-surface);
  border: 1px solid var(--v2-line-soft);
  box-shadow: inset 0 1px 0 var(--v2-specular);
  flex-shrink: 0;
}

.import-input {
  flex: 1 1 160px;
  min-width: 0;
  height: 28px;
  box-sizing: border-box;
  border: 1px solid var(--v2-line-soft);
  background: var(--ui-well);
  border-radius: 7px;
  color: var(--v2-ink);
  font-size: 11px;
  padding: 0 8px;
  outline: none;
}

.import-input:focus {
  border-color: color-mix(in srgb, var(--v2-accent) 46%, var(--v2-line));
}

.import-btn {
  height: 28px;
  border: 1px solid var(--v2-line-soft);
  background: var(--ui-well);
  color: var(--v2-ink);
  border-radius: 7px;
  font-size: 11px;
  font-weight: 550;
  padding: 0 9px;
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 160ms ease, border-color 160ms ease, color 160ms ease;
}

.import-btn:not(.ghost):not(:disabled) {
  background-color: var(--v2-accent);
  background-image: var(--pixel-dither);
  border-color: color-mix(in srgb, #000 18%, var(--v2-accent));
  box-shadow: var(--pixel-bevel-sm);
  color: var(--v2-on-accent);
  font-weight: 600;
}

.import-btn:hover:not(:disabled) {
  background: var(--ui-hover);
}

.import-btn:not(.ghost):hover:not(:disabled) {
  background-color: var(--v2-accent);
  filter: brightness(1.06);
}

.import-btn:disabled {
  opacity: 0.45;
  cursor: default;
}

.import-msg {
  width: 100%;
  font-size: 10.5px;
  color: var(--v2-secondary);
}

/* ===== Restored Custom Player (ef6c41b) ===== */
.now-playing {
  flex-shrink: 0;
}

.radio-content {
  position: relative;
  border-radius: 15px;
  padding: 12px 14px 11px;
  display: flex;
  flex-direction: column;
  gap: 9px;
  background:
    radial-gradient(ellipse at 92% 10%, var(--v2-glow), transparent 64%),
    var(--v2-surface);
  box-shadow:
    inset 0 1px 0 var(--v2-specular),
    0 6px 16px var(--v2-shadow);
  border: 1px solid var(--v2-line-soft);
  transition: background 360ms ease, border-color 280ms ease, box-shadow 280ms ease;
}

.radio-content.is-playing {
  border-color: color-mix(in srgb, var(--v2-accent) 34%, var(--v2-line));
}

.radio-eyebrow {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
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

.radio-mode-chip {
  margin-left: auto;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.06em;
}

.station-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.station-name {
  font-size: 16px;
  font-weight: 600;
  color: var(--v2-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.station-desc {
  font-size: 11.5px;
  color: var(--v2-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.player-controls {
  display: flex;
  align-items: center;
  gap: 12px;
}

.play-btn {
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--v2-surface);
  border: 1px solid var(--v2-line);
  border-radius: 11px;
  box-shadow: var(--pixel-keycap);
  color: var(--v2-ink);
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 220ms ease, border-color 220ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease;
  position: relative;
  overflow: hidden;
}

.play-btn:hover:not(:disabled) {
  border-color: var(--v2-accent);
  color: var(--v2-accent);
}

.play-btn:active:not(:disabled) {
  transform: translate3d(0, 2px, 0);
  box-shadow: var(--pixel-keycap-pressed);
}

.play-btn.is-playing {
  background-color: var(--focus-color);
  background-image: var(--pixel-dither-coarse);
  border-color: color-mix(in srgb, #000 20%, var(--focus-color));
  color: var(--v2-on-accent);
  box-shadow: var(--pixel-bevel);
}

.play-btn.is-playing:hover:not(:disabled) {
  filter: brightness(1.06);
  color: var(--v2-on-accent);
}

.play-btn.is-playing:active:not(:disabled) {
  transform: translate3d(0, 2px, 0);
  box-shadow: var(--pixel-bevel-pressed);
}

.play-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.play-btn svg {
  width: 19px;
  height: 19px;
  position: relative;
  z-index: 1;
}

.volume-row {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.vol-icon {
  width: 16px;
  height: 16px;
  color: var(--v2-secondary);
  flex-shrink: 0;
  image-rendering: pixelated;
}

.volume-slider {
  flex: 1;
  min-width: 0;
  -webkit-appearance: none;
  appearance: none;
  height: 6px;
  background-image:
    repeating-linear-gradient(
      90deg,
      transparent 0 10px,
      var(--v2-surface) 10px 13px
    ),
    linear-gradient(
      90deg,
      var(--v2-accent) 0 var(--volume, 0%),
      color-mix(in srgb, var(--v2-ink) 12%, transparent) var(--volume, 0%) 100%
    );
  border-radius: 2px;
  outline: none;
  cursor: pointer;
}

.volume-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 10px;
  height: 14px;
  background: var(--v2-accent);
  border: 1px solid color-mix(in srgb, #000 18%, var(--v2-accent));
  border-radius: 2px;
  cursor: pointer;
  box-shadow: var(--pixel-bevel-sm);
  transition: transform 0.16s ease, filter 0.16s ease;
}

.volume-slider::-webkit-slider-thumb:hover {
  transform: scale(1.08);
  filter: brightness(1.08);
}

.vol-value {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  color: var(--v2-secondary);
  min-width: 26px;
  flex-shrink: 0;
}

.timeline {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 16px;
}

.time-label {
  min-width: 38px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--v2-muted);
  flex-shrink: 0;
}

.live-divider {
  flex: 1;
  height: 2px;
  background: repeating-linear-gradient(
    90deg,
    var(--v2-line) 0 4px,
    transparent 4px 8px
  );
}

.progress-track {
  position: relative;
  flex: 1;
  height: 16px;
  display: flex;
  align-items: center;
  cursor: pointer;
  touch-action: none;
}

.progress-track.disabled {
  cursor: default;
  opacity: 0.5;
}

.progress-track::before {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  height: 3px;
  border-radius: 2px;
  background: var(--ui-hover);
}

.progress-fill {
  position: absolute;
  left: 0;
  height: 4px;
  border-radius: 0;
  background-color: var(--focus-color);
  pointer-events: none;
  transition: width 0.12s linear;
}

.progress-track.dragging .progress-fill {
  transition: none;
}

.progress-thumb {
  position: absolute;
  width: 8px;
  height: 8px;
  border-radius: 1px;
  background: var(--v2-accent);
  box-shadow: var(--pixel-bevel-sm);
  transform: translateX(-50%);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.15s ease;
}

.progress-track:hover .progress-thumb,
.progress-track.dragging .progress-thumb {
  opacity: 1;
}

.live-badge {
  flex-shrink: 0;
  padding: 2px 6px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--v2-danger, #c44a3f) 14%, transparent);
  border: 1px solid color-mix(in srgb, var(--v2-danger, #c44a3f) 34%, transparent);
  color: var(--v2-danger, #c44a3f);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.08em;
}

.live-hint {
  flex-shrink: 0;
  font-size: 9px;
  color: var(--v2-muted);
}

.radio-deck-screen {
  position: relative;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 10px;
  height: 42px;
  overflow: hidden;
  padding: 6px 8px;
  border-radius: 10px;
  background-color: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
  box-shadow: var(--pixel-lcd-well);
}

.deck-scene-bg {
  position: absolute;
  inset: 0;
  z-index: 0;
  opacity: 0.9;
  pointer-events: none;
}

.spectrum-bars {
  position: relative;
  z-index: 1;
  flex: 1;
  min-width: 0;
  height: 100%;
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  align-items: end;
  gap: 3px;
}

.spectrum-bar {
  height: 4px;
  border-radius: 1px;
  background: color-mix(in srgb, var(--v2-accent) 30%, var(--v2-line));
  transition: height 200ms steps(3, end), background 220ms ease;
}

.radio-deck-screen.active .spectrum-bar {
  height: var(--peak, 68%);
  background-color: var(--v2-accent);
  background-image: repeating-linear-gradient(
    to top,
    var(--v2-accent) 0 3px,
    transparent 3px 5px
  );
  animation: deck-spectrum 0.96s steps(4, end) infinite;
  animation-delay: var(--delay, 0s);
  transform-origin: bottom;
}

.radio-deck-screen.loading .spectrum-bar {
  height: 42%;
  background: var(--v2-alert);
  animation: deck-spectrum 0.6s steps(3, end) infinite;
  animation-delay: var(--delay, 0s);
  transform-origin: bottom;
}

@keyframes deck-spectrum {
  0%, 100% { transform: scaleY(0.32); }
  50% { transform: scaleY(1); }
}

.deck-readout {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: space-between;
  height: 100%;
  flex-shrink: 0;
  padding: 2px 6px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--v2-surface) 76%, transparent);
  border: 1px solid var(--v2-line-soft);
  font-variant-numeric: tabular-nums;
}

.deck-tag {
  font-size: 8.5px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--v2-accent);
  line-height: 1;
}

.deck-state {
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--v2-muted);
  line-height: 1;
}

.radio-deck-screen.active .deck-state {
  color: var(--v2-accent);
}

.error-msg {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--v2-danger, #c44a3f) 10%, var(--ui-well));
  border: 1px solid color-mix(in srgb, var(--v2-danger, #c44a3f) 28%, var(--v2-line));
  font-size: 11px;
  line-height: 1.45;
  color: var(--v2-danger, #c44a3f);
}

.error-text {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.error-dismiss {
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
}

/* ===== Compact Tuner Tabs (Zero Overflow!) ===== */
.channel-tabs {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 4px;
  padding: 2px;
  border-radius: 11px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
  box-shadow: inset 0 1px 0 var(--v2-specular);
  flex-shrink: 0;
}

.channel-tab {
  height: 26px;
  padding: 0 4px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--v2-muted);
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  white-space: nowrap;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
}

.channel-tab:hover {
  color: var(--v2-ink);
}

.channel-tab.active {
  background: var(--v2-surface);
  border-color: color-mix(in srgb, var(--v2-accent) 24%, var(--v2-line));
  color: var(--v2-accent);
  font-weight: 650;
  box-shadow: var(--floating-pill-shadow);
}

.tab-badge {
  padding: 0 4px;
  height: 14px;
  line-height: 14px;
  border-radius: 4px;
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
  font-size: 9px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

/* ===== Focused Channel List ===== */
.station-list-wrapper {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
  padding: 1px 2px 10px 0;
}

.station-list-wrapper::-webkit-scrollbar {
  width: 4px;
}

.station-list-wrapper::-webkit-scrollbar-track {
  background: transparent;
}

.station-list-wrapper::-webkit-scrollbar-thumb {
  background: var(--ui-hover);
  border-radius: 2px;
}

.station-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.station-item {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 10px;
  background: var(--v2-surface);
  border: 1px solid var(--v2-line-soft);
  border-radius: 13px;
  box-shadow: inset 0 1px 0 var(--v2-specular);
  cursor: pointer;
  transition: background-color 160ms ease, border-color 160ms ease, color 160ms ease;
  color: var(--v2-secondary);
  text-align: left;
  width: 100%;
}

.station-item:hover {
  background: color-mix(in srgb, var(--v2-accent) 5%, var(--v2-surface));
  border-color: color-mix(in srgb, var(--v2-accent) 28%, var(--v2-line));
  color: var(--v2-ink);
}

.station-item.active {
  background-color: color-mix(in srgb, var(--focus-color) 10%, var(--v2-surface));
  border-color: color-mix(in srgb, var(--focus-color) 40%, var(--v2-line));
  box-shadow: inset 0 1px 0 var(--v2-specular), inset 3px 0 0 var(--focus-color);
  color: var(--v2-ink);
}

.item-icon {
  position: relative;
  width: 30px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
  border-radius: 8px;
  box-shadow: var(--pixel-keycap);
  color: var(--v2-secondary);
  transition: background 160ms ease, border-color 160ms ease, color 160ms ease;
}

.station-item:hover .item-icon {
  border-color: color-mix(in srgb, var(--v2-accent) 30%, var(--v2-line));
  color: var(--v2-accent);
}

.station-item.active .item-icon {
  background-color: var(--focus-color);
  background-image: var(--pixel-dither);
  border-color: color-mix(in srgb, #000 18%, var(--focus-color));
  box-shadow: var(--pixel-bevel-sm);
  color: var(--v2-on-accent);
}

.item-icon svg {
  width: 15px;
  height: 15px;
  image-rendering: pixelated;
}

.playing-indicator {
  position: absolute;
  bottom: 2px;
  right: 2px;
  display: flex;
  align-items: flex-end;
  gap: 1.5px;
  height: 8px;
}

.playing-indicator span {
  width: 2px;
  background: var(--v2-on-accent);
  border-radius: 1px;
  animation: eq-bar 0.8s ease-in-out infinite;
}

.playing-indicator span:nth-child(1) { height: 3px; animation-delay: 0s; }
.playing-indicator span:nth-child(2) { height: 6px; animation-delay: 0.15s; }
.playing-indicator span:nth-child(3) { height: 4px; animation-delay: 0.3s; }

@keyframes eq-bar {
  0%, 100% { height: 3px; }
  50% { height: 8px; }
}

.item-content {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.item-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.item-name {
  min-width: 0;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tag {
  font-size: 9px;
  font-weight: 550;
  padding: 1px 5px;
  background: var(--ui-well);
  border-radius: 4px;
  color: var(--v2-muted);
  white-space: nowrap;
  flex-shrink: 0;
}

.station-item.active .tag {
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
}

.item-desc {
  font-size: 10.5px;
  line-height: 1.3;
  color: var(--v2-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.station-item.active .item-desc {
  color: var(--v2-secondary);
}

.custom-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.item-rename,
.item-remove {
  border: 0;
  background: transparent;
  color: var(--v2-muted);
  width: 22px;
  height: 22px;
  padding: 3px;
  border-radius: 5px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  opacity: 0.72;
  transition: background-color 140ms ease, color 140ms ease, opacity 140ms ease;
}

.item-rename svg,
.item-remove svg {
  width: 12px;
  height: 12px;
}

.item-rename:hover {
  opacity: 1;
  color: var(--v2-accent);
  background: var(--v2-accent-soft);
}

.item-remove:hover {
  opacity: 1;
  color: var(--v2-danger, #c44a3f);
  background: color-mix(in srgb, var(--v2-danger, #c44a3f) 14%, transparent);
}

.rename-input {
  flex: 1;
  min-width: 0;
  border: 1px solid var(--v2-line);
  background: var(--ui-well);
  border-radius: 6px;
  color: inherit;
  font-size: 12px;
  padding: 1px 6px;
  outline: none;
}

.custom-empty {
  padding: 20px 14px;
  border-radius: 12px;
  border: 1px dashed var(--v2-line);
  background: var(--v2-surface);
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
}

.custom-empty-title {
  margin: 0;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--v2-ink);
}

.custom-empty-sub {
  margin: 0;
  font-size: 11px;
  color: var(--v2-muted);
  line-height: 1.5;
}

.custom-empty-btn {
  margin-top: 6px;
  padding: 5px 12px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: var(--v2-accent);
  color: var(--v2-on-accent);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}

.drawer-pop-enter-active,
.drawer-pop-leave-active {
  transition: opacity 150ms ease, transform 150ms ease;
}

.drawer-pop-enter-from,
.drawer-pop-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
</style>
