<script setup lang="ts">
import { computed, ref } from 'vue'
import type { TimerPhase } from '../composables/useTimer'
import type { IslandQuickTask } from '../composables/useTimerBridge'
import type { IslandFilePreview } from '../composables/useFileShelf'
import type { IslandClipPreview } from '../composables/useClipboardHistory'
import { fileBadgeLabel, formatFileSize } from '../composables/useFileShelf'

const QUICK_STATIONS = [
  { id: 'coderadio', label: 'Code' },
  { id: 'instrumental', label: '器乐' },
  { id: 'radioparadise', label: '精选' },
  { id: 'scenichd', label: '声景' },
  { id: 'paradisemellow', label: '温柔' },
  { id: 'cityfm', label: '都会' },
  { id: 'lofi', label: 'Lo-Fi' },
  { id: 'lautjazz', label: '爵士' },
] as const

const props = defineProps<{
  scale: number
  phase: TimerPhase
  running: boolean
  hasActiveSession: boolean
  formattedTime: string
  progress: number
  activeTaskId?: string | null
  activeTaskTitle?: string | null
  activeSubtaskTitle?: string | null
  nextTaskTitle?: string | null
  quickTasks: IslandQuickTask[]
  todayPomodoros: number
  todayFocusMinutes: number
  companionAvatarUrl: string
  companionName: string
  radioPlaying: boolean
  radioLoading?: boolean
  radioVolume?: number
  radioStationId?: string | null
  radioStationName?: string | null
  radioStationDesc?: string | null
  fileCount: number
  recentFiles: IslandFilePreview[]
  copiedFileId?: string | null
  clipCount: number
  recentClips: IslandClipPreview[]
  copiedClipId?: string | null
}>()

const emit = defineEmits<{
  toggleTimer: []
  skipTimer: []
  startTask: [taskId: string]
  completeTask: [taskId: string]
  toggleRadio: []
  prevRadio: []
  nextRadio: []
  playStation: [stationId: string]
  setRadioVolume: [volume: number]
  copyFile: [id: string]
  openFile: [id: string]
  revealFile: [id: string]
  copyClip: [id: string]
  openFiles: []
  openPanel: []
  close: []
}>()

type ContextTab = 'files' | 'clips' | 'radio'
const manualTab = ref<ContextTab | null>(null)

const activeTab = computed<ContextTab>(() => {
  if (manualTab.value) return manualTab.value
  if (props.radioPlaying || props.radioLoading) return 'radio'
  if (props.recentFiles.length > 0) return 'files'
  if (props.recentClips.length > 0) return 'clips'
  return 'files'
})

const topSummaryText = computed(() => {
  if (props.running) {
    return props.phase === 'break'
      ? `${props.companionName} · 休息倒计时`
      : `${props.companionName} · 深度专注中`
  }
  if (props.hasActiveSession) {
    return `${props.companionName} · 计时已暂停`
  }
  return `${props.companionName} · 今日 ${props.todayPomodoros} 番茄 · ${props.todayFocusMinutes}m`
})

const focusTitle = computed(() => {
  if (props.hasActiveSession) return props.activeTaskTitle || '自由专注'
  return props.nextTaskTitle || '自由专注'
})

const focusSubtitle = computed(() => {
  if (props.hasActiveSession && props.activeSubtaskTitle) return `↳ ${props.activeSubtaskTitle}`
  if (props.hasActiveSession) return props.phase === 'break' ? '放松片刻，保持呼吸' : '点击下方任务可随时切换'
  return props.quickTasks.length > 0 ? '点击任务即刻开跑' : '准备开启一段专注'
})

const progressPct = computed(() => `${Math.round(Math.max(0, Math.min(1, props.progress)) * 100)}%`)

const skipTooltip = computed(() =>
  props.phase === 'focus' ? '提前进入休息' : '结束当前休息',
)

const radioSubtitle = computed(() => {
  if (props.radioLoading) return '正在连接音频流…'
  if (props.radioPlaying) return props.radioStationDesc || '正在播放专注背景音'
  return props.radioStationDesc || '已暂停 · 点击播放'
})

const effectiveVolume = computed(() => Math.max(0, Math.min(100, Math.round(props.radioVolume ?? 50))))

function clipKindLabel(kind: IslandClipPreview['kind']): string {
  if (kind === 'link') return '链接'
  if (kind === 'code') return '代码'
  return '文本'
}

function onVolumeInput(event: Event) {
  const value = Number((event.target as HTMLInputElement).value)
  if (Number.isFinite(value)) emit('setRadioVolume', value)
}
</script>

<template>
  <div
    class="nook-card"
    :style="{ '--hud-scale': scale }"
    role="region"
    aria-label="灵动岛右键快捷指挥卡"
    @click.stop
    @contextmenu.prevent.stop="emit('close')"
  >
    <!-- 顶部状态条：伙伴陪伴汇总 + 展开主面板 + 收起 -->
    <div class="nook-top-strip">
      <div class="top-status">
        <span
          class="top-dot"
          :class="{
            'is-focus': running && phase === 'focus',
            'is-break': running && phase === 'break',
          }"
          aria-hidden="true"
        />
        <span class="top-text">{{ topSummaryText }}</span>
      </div>

      <div class="top-actions">
        <button
          type="button"
          class="top-panel-btn"
          title="展开完整专注面板"
          @click.stop="emit('openPanel')"
        >
          <span>主面板</span>
          <svg width="9" height="9" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path d="M4.2 2.5H9.5V7.8M9.2 2.8L2.8 9.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>

        <button
          type="button"
          class="ctx-close"
          title="收起微卡 (右键 / Esc / 点外部)"
          aria-label="收起微卡"
          @click.stop="emit('close')"
        >
          <svg width="9" height="9" viewBox="0 0 10 10" fill="none" aria-hidden="true">
            <path d="M2.2 2.2L7.8 7.8M7.8 2.2L2.2 7.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
          </svg>
        </button>
      </div>
    </div>

    <!-- 主体双栏 Bento 网格 -->
    <div class="nook-grid">
      <!-- 左栏：专注计时 + 快捷核心待办（最多 5 条，支持滚轮） -->
      <div
        class="nook-pane nook-focus-pane"
        :class="{ 'is-running': running, 'is-break': phase === 'break' && hasActiveSession }"
      >
        <div class="focus-hero">
          <div class="focus-head">
            <div class="pet-chip" :class="{ 'is-bouncing': running }">
              <img
                :src="companionAvatarUrl"
                :alt="companionName"
                class="pet-sprite"
                draggable="false"
              />
            </div>
            <div class="focus-meta">
              <div class="focus-title" :title="focusTitle">{{ focusTitle }}</div>
              <div class="focus-sub" :title="focusSubtitle">{{ focusSubtitle }}</div>
            </div>
          </div>

          <div class="focus-clock-row">
            <div class="clock-col">
              <div class="clock-line">
                <span class="clock-readout">{{ formattedTime }}</span>
                <span v-if="hasActiveSession" class="clock-pct">{{ progressPct }}</span>
              </div>
              <div class="clock-progress" aria-hidden="true">
                <span
                  class="clock-progress-fill"
                  :style="{ width: hasActiveSession ? progressPct : '0%' }"
                />
              </div>
            </div>

            <div class="focus-actions">
              <button
                v-if="hasActiveSession"
                type="button"
                class="circle-btn ghost"
                :title="skipTooltip"
                :aria-label="skipTooltip"
                @click.stop="emit('skipTimer')"
              >
                <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                  <path d="M2.5 2.5L7.3 6L2.5 9.5V2.5Z" fill="currentColor" />
                  <rect x="8.3" y="2.5" width="1.5" height="7" rx="0.6" fill="currentColor" />
                </svg>
              </button>

              <button
                type="button"
                class="circle-btn primary"
                :class="{ running }"
                :title="running ? '暂停计时' : (hasActiveSession ? '继续计时' : '开始专注')"
                :aria-label="running ? '暂停计时' : '开始专注'"
                @click.stop="emit('toggleTimer')"
              >
                <svg v-if="running" width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                  <rect x="2.6" y="2.2" width="2.4" height="7.6" rx="0.8" fill="currentColor" />
                  <rect x="7" y="2.2" width="2.4" height="7.6" rx="0.8" fill="currentColor" />
                </svg>
                <svg v-else width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                  <path d="M3.4 2.1L9.6 6L3.4 9.9V2.1Z" fill="currentColor" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        <div class="quick-tasks-box nook-scroll">
          <template v-if="quickTasks.length > 0">
            <div
              v-for="task in quickTasks"
              :key="task.id"
              class="quick-task-row"
              :class="{ 'is-active': activeTaskId === task.id }"
            >
              <button
                type="button"
                class="task-check-btn"
                title="标记完成"
                aria-label="标记完成"
                @click.stop="emit('completeTask', task.id)"
              />
              <button
                type="button"
                class="task-main-btn"
                :title="activeTaskId === task.id && running ? `暂停「${task.title}」` : `开始专注「${task.title}」`"
                @click.stop="emit('startTask', task.id)"
              >
                <span class="task-name">{{ task.title }}</span>
                <span v-if="activeTaskId === task.id && running" class="task-live-tag">进行中</span>
                <span v-else-if="task.pomodoros > 0" class="task-pomo">×{{ task.pomodoros }}</span>
                <span v-else class="task-go-icon" aria-hidden="true">▶</span>
              </button>
            </div>
          </template>
          <div v-else class="quick-tasks-empty">
            <span>暂无待办 · 点上方 ▶ 开启自由专注</span>
          </div>
        </div>
      </div>

      <!-- 右栏：文件（最多 8 条） / 剪贴板（最多 8 条） / 电台（8 频道速切 + 音量） -->
      <div class="nook-pane nook-context-pane">
        <div class="context-head">
          <div class="ctx-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              class="ctx-tab"
              :class="{ active: activeTab === 'files' }"
              :aria-selected="activeTab === 'files'"
              @click.stop="manualTab = 'files'"
            >
              <span>文件</span>
              <span v-if="fileCount > 0" class="ctx-num">{{ fileCount }}</span>
            </button>
            <button
              type="button"
              role="tab"
              class="ctx-tab"
              :class="{ active: activeTab === 'clips' }"
              :aria-selected="activeTab === 'clips'"
              @click.stop="manualTab = 'clips'"
            >
              <span>剪贴板</span>
              <span v-if="clipCount > 0" class="ctx-num">{{ clipCount }}</span>
            </button>
            <button
              type="button"
              role="tab"
              class="ctx-tab"
              :class="{ active: activeTab === 'radio' }"
              :aria-selected="activeTab === 'radio'"
              @click.stop="manualTab = 'radio'"
            >
              <span v-if="radioPlaying" class="ctx-live-dot" aria-hidden="true" />
              <span>电台</span>
            </button>
          </div>
        </div>

        <!-- Tab 1 · 文件托盘（最多 8 条，可滚动） -->
        <div v-if="activeTab === 'files'" class="tray-list-body nook-scroll">
          <template v-if="recentFiles.length > 0">
            <div
              v-for="file in recentFiles"
              :key="file.id"
              class="file-tray-row"
              :class="{ 'is-copied': copiedFileId === file.id }"
            >
              <button
                type="button"
                class="file-row-main"
                :title="`点击复制「${file.name}」(${formatFileSize(file.size, file.isDir)})，直接 Ctrl+V 粘贴`"
                @click.stop="emit('copyFile', file.id)"
              >
                <span class="file-ext" :class="{ 'is-dir': file.isDir }">
                  {{ fileBadgeLabel(file.ext, file.isDir) }}
                </span>
                <span class="file-name">{{ file.name }}</span>
                <span v-if="copiedFileId === file.id" class="file-state is-done">✓ 已复制</span>
                <span v-else class="file-size">{{ formatFileSize(file.size, file.isDir) }}</span>
              </button>

              <div class="file-row-ops">
                <button
                  type="button"
                  class="file-mini-op"
                  title="打开文件"
                  aria-label="打开文件"
                  @click.stop="emit('openFile', file.id)"
                >
                  <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                    <path d="M4.5 2.5H9.5V7.5M9.2 2.8L3 9" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                </button>
                <button
                  type="button"
                  class="file-mini-op"
                  title="在文件夹中定位"
                  aria-label="在文件夹中定位"
                  @click.stop="emit('revealFile', file.id)"
                >
                  <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                    <path d="M1.8 3.2C1.8 2.65 2.25 2.2 2.8 2.2H4.7L5.6 3.2H9.2C9.75 3.2 10.2 3.65 10.2 4.2V8.8C10.2 9.35 9.75 9.8 9.2 9.8H2.8C2.25 9.8 1.8 9.35 1.8 8.8V3.2Z" stroke="currentColor" stroke-width="1.2" />
                  </svg>
                </button>
              </div>
            </div>
          </template>

          <button
            v-else
            type="button"
            class="file-empty-well"
            @click.stop="emit('openFiles')"
          >
            <span class="file-empty-title">拖文件到灵动岛暂存</span>
            <span class="file-empty-sub">零拷贝引用 · 随时一键 Ctrl+V 粘贴</span>
          </button>
        </div>

        <!-- Tab 2 · 剪贴板速取（最多 8 条，点行即复制） -->
        <div v-else-if="activeTab === 'clips'" class="tray-list-body nook-scroll">
          <template v-if="recentClips.length > 0">
            <button
              v-for="clip in recentClips"
              :key="clip.id"
              type="button"
              class="clip-tray-row"
              :class="{ 'is-copied': copiedClipId === clip.id }"
              :title="clip.text"
              @click.stop="emit('copyClip', clip.id)"
            >
              <span class="clip-kind-tag" :class="`kind-${clip.kind}`">
                {{ clipKindLabel(clip.kind) }}
              </span>
              <span class="clip-text">{{ clip.text }}</span>
              <span v-if="copiedClipId === clip.id" class="file-state is-done">✓ 已复制</span>
              <span v-else class="clip-copy-hint">复制</span>
            </button>
          </template>
          <div v-else class="file-empty-well static-empty">
            <span class="file-empty-title">暂无剪贴板历史</span>
            <span class="file-empty-sub">日常 Ctrl+C 复制的文本会自动出现在这里</span>
          </div>
        </div>

        <!-- Tab 3 · 专注电台（播控 + 音量条 + 8 频道速切） -->
        <div v-else class="radio-deck-body">
          <div class="radio-info-row">
            <div class="radio-eq" :class="{ playing: radioPlaying }" aria-hidden="true">
              <i /><i /><i /><i />
            </div>
            <div class="radio-copy">
              <div class="radio-name" :title="radioStationName || '专注电台'">
                {{ radioStationName || 'Code Radio' }}
              </div>
              <div class="radio-sub" :title="radioSubtitle">{{ radioSubtitle }}</div>
            </div>
            <div class="radio-transport">
              <button
                type="button"
                class="circle-btn ghost xs"
                title="上一个电台"
                aria-label="上一个电台"
                @click.stop="emit('prevRadio')"
              >
                <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                  <rect x="2.2" y="2.6" width="1.4" height="6.8" rx="0.5" fill="currentColor" />
                  <path d="M9.6 2.6L4.6 6L9.6 9.4V2.6Z" fill="currentColor" />
                </svg>
              </button>

              <button
                type="button"
                class="circle-btn primary sm"
                :class="{ running: radioPlaying }"
                :title="radioPlaying ? '暂停电台' : '播放电台'"
                :aria-label="radioPlaying ? '暂停电台' : '播放电台'"
                @click.stop="emit('toggleRadio')"
              >
                <svg v-if="radioPlaying" width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                  <rect x="2.6" y="2.2" width="2.4" height="7.6" rx="0.8" fill="currentColor" />
                  <rect x="7" y="2.2" width="2.4" height="7.6" rx="0.8" fill="currentColor" />
                </svg>
                <svg v-else width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                  <path d="M3.4 2.1L9.6 6L3.4 9.9V2.1Z" fill="currentColor" />
                </svg>
              </button>

              <button
                type="button"
                class="circle-btn ghost xs"
                title="下一个电台"
                aria-label="下一个电台"
                @click.stop="emit('nextRadio')"
              >
                <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                  <path d="M2.4 2.6L7.4 6L2.4 9.4V2.6Z" fill="currentColor" />
                  <rect x="8.4" y="2.6" width="1.4" height="6.8" rx="0.5" fill="currentColor" />
                </svg>
              </button>
            </div>
          </div>

          <label class="radio-vol-row" title="调节专注电台音量" @click.stop>
            <svg class="vol-icon" width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M2 4.5H4.2L6.8 2.4V9.6L4.2 7.5H2V4.5Z" fill="currentColor" />
              <path d="M8.4 4.2C9.1 4.9 9.1 7.1 8.4 7.8" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
            </svg>
            <input
              type="range"
              class="radio-vol-slider"
              min="0"
              max="100"
              step="2"
              :value="effectiveVolume"
              aria-label="电台音量"
              @input="onVolumeInput"
            />
            <span class="vol-num">{{ effectiveVolume }}%</span>
          </label>

          <div class="radio-presets">
            <button
              v-for="preset in QUICK_STATIONS"
              :key="preset.id"
              type="button"
              class="radio-preset-chip"
              :class="{ active: radioStationId === preset.id }"
              @click.stop="emit('playStation', preset.id)"
            >
              {{ preset.label }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.nook-card {
  display: flex;
  flex-direction: column;
  gap: calc(7px * var(--hud-scale, 1));
  width: 100%;
  height: 100%;
  padding: calc(8px * var(--hud-scale, 1)) calc(10px * var(--hud-scale, 1)) calc(10px * var(--hud-scale, 1));
  box-sizing: border-box;
  color: var(--v2-ink);
  font-family: var(--font-ui);
}

.nook-top-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: calc(20px * var(--hud-scale, 1));
  padding: 0 2px;
  flex-shrink: 0;
}

.top-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.top-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--v2-idle);
  flex-shrink: 0;
}

.top-dot.is-focus {
  background: var(--v2-accent);
  animation: nook-pulse 1.5s ease-in-out infinite;
}

.top-dot.is-break {
  background: var(--v2-break);
  animation: nook-pulse 1.5s ease-in-out infinite;
}

.top-text {
  font-size: calc(11px * var(--hud-scale, 1));
  font-weight: 600;
  color: var(--v2-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.top-actions {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.top-panel-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: calc(20px * var(--hud-scale, 1));
  padding: 0 calc(8px * var(--hud-scale, 1));
  border-radius: 999px;
  border: 1px solid var(--v2-line);
  background: var(--v2-surface);
  color: var(--v2-secondary);
  font-family: inherit;
  font-size: calc(10.5px * var(--hud-scale, 1));
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease;
}

.top-panel-btn:hover {
  color: var(--v2-accent);
  border-color: color-mix(in srgb, var(--v2-accent) 36%, var(--v2-line));
}

.ctx-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: calc(20px * var(--hud-scale, 1));
  height: calc(20px * var(--hud-scale, 1));
  padding: 0;
  border-radius: 999px;
  border: 0;
  background: transparent;
  color: var(--v2-muted);
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.ctx-close:hover {
  background: var(--ui-well);
  color: var(--v2-ink);
}

.nook-grid {
  display: grid;
  grid-template-columns: 0.96fr 1.12fr;
  gap: calc(8px * var(--hud-scale, 1));
  flex: 1;
  min-height: 0;
}

.nook-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: calc(9px * var(--hud-scale, 1)) calc(10px * var(--hud-scale, 1));
  border-radius: calc(14px * var(--hud-scale, 1));
  background: var(--v2-surface);
  border: 1px solid var(--v2-line-soft);
  box-shadow: inset 0 1px 0 var(--v2-specular);
  box-sizing: border-box;
}

.nook-focus-pane.is-running {
  border-color: color-mix(in srgb, var(--v2-accent) 34%, var(--v2-line));
}

.nook-focus-pane.is-break.is-running {
  border-color: color-mix(in srgb, var(--v2-break) 38%, var(--v2-line));
}

.focus-hero {
  display: flex;
  flex-direction: column;
  gap: calc(7px * var(--hud-scale, 1));
  flex-shrink: 0;
}

.focus-head {
  display: flex;
  align-items: center;
  gap: calc(8px * var(--hud-scale, 1));
  min-width: 0;
}

.pet-chip {
  width: calc(36px * var(--hud-scale, 1));
  height: calc(36px * var(--hud-scale, 1));
  border-radius: calc(10px * var(--hud-scale, 1));
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.nook-focus-pane.is-running .pet-chip {
  background: var(--v2-accent-soft);
  border-color: color-mix(in srgb, var(--v2-accent) 26%, var(--v2-line));
}

.pet-sprite {
  width: calc(30px * var(--hud-scale, 1));
  height: calc(30px * var(--hud-scale, 1));
  object-fit: contain;
  image-rendering: pixelated;
}

.pet-chip.is-bouncing .pet-sprite {
  animation: nook-pet-bob 1.2s ease-in-out infinite alternate;
}

@keyframes nook-pet-bob {
  from {
    transform: translate3d(0, 0.5px, 0);
  }
  to {
    transform: translate3d(0, -2px, 0);
  }
}

.focus-meta {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.focus-title {
  font-size: calc(12.5px * var(--hud-scale, 1));
  font-weight: 650;
  color: var(--v2-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.25;
}

.focus-sub {
  font-size: calc(10px * var(--hud-scale, 1));
  color: var(--v2-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.2;
}

.focus-clock-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: calc(8px * var(--hud-scale, 1));
}

.clock-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.clock-line {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.clock-readout {
  font-family: var(--font-mono);
  font-size: calc(21px * var(--hud-scale, 1));
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  color: var(--v2-ink);
}

.clock-pct {
  font-family: var(--font-mono);
  font-size: calc(10px * var(--hud-scale, 1));
  font-weight: 600;
  color: var(--v2-secondary);
  font-variant-numeric: tabular-nums;
}

.nook-focus-pane.is-running .clock-readout {
  color: var(--v2-accent);
}

.nook-focus-pane.is-break.is-running .clock-readout {
  color: var(--v2-break);
}

.clock-progress {
  width: 100%;
  height: 3.5px;
  border-radius: 999px;
  background: var(--v2-line);
  overflow: hidden;
}

.clock-progress-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--v2-accent);
  transition: width 240ms ease;
}

.nook-focus-pane.is-break .clock-progress-fill {
  background: var(--v2-break);
}

.focus-actions {
  display: inline-flex;
  align-items: center;
  gap: calc(5px * var(--hud-scale, 1));
  flex-shrink: 0;
}

.circle-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: calc(30px * var(--hud-scale, 1));
  height: calc(30px * var(--hud-scale, 1));
  padding: 0;
  border-radius: 999px;
  border: 1px solid var(--v2-line);
  background: var(--ui-well);
  color: var(--v2-ink);
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease, transform 90ms ease;
}

.circle-btn:active {
  transform: scale(0.92);
}

.circle-btn.sm {
  width: calc(26px * var(--hud-scale, 1));
  height: calc(26px * var(--hud-scale, 1));
}

.circle-btn.xs {
  width: calc(22px * var(--hud-scale, 1));
  height: calc(22px * var(--hud-scale, 1));
}

.circle-btn.primary {
  background: var(--v2-accent);
  border-color: transparent;
  color: var(--v2-on-accent);
}

.circle-btn.primary:hover {
  filter: brightness(1.07);
}

.circle-btn.primary.running {
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
  border-color: color-mix(in srgb, var(--v2-accent) 36%, transparent);
}

.circle-btn.ghost {
  width: calc(25px * var(--hud-scale, 1));
  height: calc(25px * var(--hud-scale, 1));
  color: var(--v2-secondary);
}

.circle-btn.ghost:hover {
  background: var(--ui-hover);
  color: var(--v2-ink);
  border-color: color-mix(in srgb, var(--v2-accent) 30%, var(--v2-line));
}

.nook-scroll {
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--v2-line) transparent;
}

.nook-scroll::-webkit-scrollbar {
  width: 4px;
}

.nook-scroll::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: var(--v2-line);
}

/* 快捷待办区 */
.quick-tasks-box {
  display: flex;
  flex-direction: column;
  gap: calc(3px * var(--hud-scale, 1));
  flex: 1;
  min-height: 0;
  margin-top: calc(7px * var(--hud-scale, 1));
  padding-top: calc(6px * var(--hud-scale, 1));
  border-top: 1px solid var(--v2-line-soft);
}

.quick-task-row {
  display: flex;
  align-items: center;
  gap: 5px;
  height: calc(23px * var(--hud-scale, 1));
  padding: 0 5px;
  border-radius: 6px;
  background: transparent;
  flex-shrink: 0;
  transition: background-color 110ms ease;
}

.quick-task-row:hover {
  background: var(--ui-well);
}

.quick-task-row.is-active {
  background: var(--v2-accent-soft);
}

.task-check-btn {
  width: 12px;
  height: 12px;
  padding: 0;
  border-radius: 3.5px;
  border: 1.5px solid var(--v2-secondary);
  background: transparent;
  cursor: pointer;
  flex-shrink: 0;
  transition: border-color 110ms ease, background-color 110ms ease;
}

.task-check-btn:hover {
  border-color: var(--v2-accent);
  background: var(--v2-accent-soft);
}

.task-main-btn {
  flex: 1;
  min-width: 0;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--v2-ink);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.task-name {
  flex: 1;
  min-width: 0;
  font-size: calc(11px * var(--hud-scale, 1));
  font-weight: 550;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.quick-task-row.is-active .task-name {
  color: var(--v2-accent);
  font-weight: 650;
}

.task-live-tag {
  font-size: calc(9.5px * var(--hud-scale, 1));
  font-weight: 650;
  color: var(--v2-accent);
  flex-shrink: 0;
}

.task-pomo {
  font-family: var(--font-mono);
  font-size: calc(9.5px * var(--hud-scale, 1));
  color: var(--v2-muted);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.task-go-icon {
  font-size: 8.5px;
  color: var(--v2-accent);
  opacity: 0;
  flex-shrink: 0;
  transition: opacity 100ms ease;
}

.quick-task-row:hover .task-go-icon {
  opacity: 1;
}

.quick-tasks-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  font-size: calc(10.5px * var(--hud-scale, 1));
  color: var(--v2-muted);
}

/* 右栏：文件 / 剪贴板 / 电台 */
.context-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-shrink: 0;
}

.ctx-tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  width: 100%;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
}

.ctx-tab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  height: calc(20px * var(--hud-scale, 1));
  padding: 0 4px;
  border-radius: 6px;
  border: 0;
  background: transparent;
  color: var(--v2-secondary);
  font-family: inherit;
  font-size: calc(10.5px * var(--hud-scale, 1));
  font-weight: 550;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.ctx-tab:hover {
  color: var(--v2-ink);
}

.ctx-tab.active {
  background: var(--v2-surface);
  color: var(--v2-accent);
  font-weight: 650;
  box-shadow: 0 1px 2px var(--v2-shadow);
}

.ctx-num {
  font-size: calc(9.5px * var(--hud-scale, 1));
  font-variant-numeric: tabular-nums;
  opacity: 0.88;
}

.ctx-live-dot {
  width: 5px;
  height: 5px;
  border-radius: 999px;
  background: var(--v2-break);
}

.tray-list-body {
  display: flex;
  flex-direction: column;
  gap: calc(4px * var(--hud-scale, 1));
  flex: 1;
  min-height: 0;
  margin-top: calc(7px * var(--hud-scale, 1));
  padding-right: 2px;
}

.file-tray-row {
  display: flex;
  align-items: center;
  gap: 2px;
  width: 100%;
  height: calc(27px * var(--hud-scale, 1));
  padding: 0 3px 0 0;
  border-radius: calc(7px * var(--hud-scale, 1));
  border: 1px solid var(--v2-line-soft);
  background: var(--ui-well);
  flex-shrink: 0;
  box-sizing: border-box;
  transition: background-color 120ms ease, border-color 120ms ease;
}

.file-tray-row:hover {
  background: var(--ui-hover);
  border-color: color-mix(in srgb, var(--v2-accent) 36%, var(--v2-line));
}

.file-tray-row.is-copied,
.clip-tray-row.is-copied {
  background: color-mix(in srgb, var(--v2-break) 15%, var(--ui-well));
  border-color: color-mix(in srgb, var(--v2-break) 42%, transparent);
}

.file-row-main {
  flex: 1;
  min-width: 0;
  height: 100%;
  display: flex;
  align-items: center;
  gap: calc(5px * var(--hud-scale, 1));
  padding: 0 4px 0 calc(6px * var(--hud-scale, 1));
  border: 0;
  background: transparent;
  color: var(--v2-ink);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.file-ext {
  padding: 1px 4px;
  min-width: 24px;
  border-radius: 4px;
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
  font-family: var(--font-mono);
  font-size: calc(8.5px * var(--hud-scale, 1));
  font-weight: 700;
  text-align: center;
  flex-shrink: 0;
}

.file-ext.is-dir {
  background: color-mix(in srgb, var(--v2-break) 16%, transparent);
  color: var(--v2-break);
}

.file-name {
  flex: 1;
  min-width: 0;
  font-size: calc(11px * var(--hud-scale, 1));
  font-weight: 550;
  color: var(--v2-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.file-size {
  font-family: var(--font-mono);
  font-size: calc(9px * var(--hud-scale, 1));
  color: var(--v2-muted);
  white-space: nowrap;
  flex-shrink: 0;
}

.file-state.is-done {
  font-size: calc(9.5px * var(--hud-scale, 1));
  font-weight: 650;
  color: var(--v2-break);
  white-space: nowrap;
  flex-shrink: 0;
}

.file-row-ops {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  flex-shrink: 0;
}

.file-mini-op {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: calc(19px * var(--hud-scale, 1));
  height: calc(19px * var(--hud-scale, 1));
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--v2-secondary);
  opacity: 0.62;
  cursor: pointer;
  transition: opacity 110ms ease, background-color 110ms ease, color 110ms ease;
}

.file-tray-row:hover .file-mini-op {
  opacity: 1;
}

.file-mini-op:hover {
  background: var(--v2-surface);
  color: var(--v2-accent);
}

/* 剪贴板速取行 */
.clip-tray-row {
  display: flex;
  align-items: center;
  gap: calc(6px * var(--hud-scale, 1));
  width: 100%;
  height: calc(27px * var(--hud-scale, 1));
  padding: 0 calc(7px * var(--hud-scale, 1));
  border-radius: calc(7px * var(--hud-scale, 1));
  border: 1px solid var(--v2-line-soft);
  background: var(--ui-well);
  color: var(--v2-ink);
  font-family: inherit;
  text-align: left;
  flex-shrink: 0;
  cursor: pointer;
  box-sizing: border-box;
  transition: background-color 120ms ease, border-color 120ms ease;
}

.clip-tray-row:hover {
  background: var(--ui-hover);
  border-color: color-mix(in srgb, var(--v2-accent) 36%, var(--v2-line));
}

.clip-kind-tag {
  padding: 1px 4px;
  border-radius: 4px;
  background: var(--v2-surface);
  color: var(--v2-secondary);
  font-size: calc(8.5px * var(--hud-scale, 1));
  font-weight: 650;
  white-space: nowrap;
  flex-shrink: 0;
}

.clip-kind-tag.kind-link {
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
}

.clip-kind-tag.kind-code {
  background: color-mix(in srgb, var(--v2-break) 16%, transparent);
  color: var(--v2-break);
}

.clip-text {
  flex: 1;
  min-width: 0;
  font-size: calc(11px * var(--hud-scale, 1));
  font-weight: 500;
  color: var(--v2-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.clip-copy-hint {
  font-size: calc(9.5px * var(--hud-scale, 1));
  font-weight: 600;
  color: var(--v2-accent);
  opacity: 0;
  white-space: nowrap;
  flex-shrink: 0;
  transition: opacity 100ms ease;
}

.clip-tray-row:hover .clip-copy-hint {
  opacity: 1;
}

.file-empty-well {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 100%;
  flex: 1;
  border-radius: calc(10px * var(--hud-scale, 1));
  border: 1px dashed var(--v2-line);
  background: transparent;
  font-family: inherit;
  cursor: pointer;
  transition: border-color 120ms ease, background-color 120ms ease;
}

.file-empty-well.static-empty {
  cursor: default;
}

.file-empty-well:not(.static-empty):hover {
  border-color: var(--v2-accent);
  background: var(--ui-well);
}

.file-empty-title {
  font-size: calc(11.5px * var(--hud-scale, 1));
  font-weight: 600;
  color: var(--v2-secondary);
}

.file-empty-sub {
  font-size: calc(9.5px * var(--hud-scale, 1));
  color: var(--v2-muted);
}

/* 电台视图 */
.radio-deck-body {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: calc(7px * var(--hud-scale, 1));
  flex: 1;
  min-height: 0;
  margin-top: calc(7px * var(--hud-scale, 1));
}

.radio-info-row {
  display: flex;
  align-items: center;
  gap: calc(7px * var(--hud-scale, 1));
  min-width: 0;
}

.radio-eq {
  display: inline-flex;
  align-items: flex-end;
  justify-content: center;
  gap: 2px;
  width: calc(24px * var(--hud-scale, 1));
  height: calc(24px * var(--hud-scale, 1));
  padding: 4px 3px;
  border-radius: 7px;
  background: var(--ui-well);
  flex-shrink: 0;
  box-sizing: border-box;
}

.radio-eq.playing {
  background: var(--v2-accent-soft);
}

.radio-eq i {
  display: block;
  width: 2px;
  height: 5px;
  border-radius: 1px;
  background: var(--v2-secondary);
}

.radio-eq.playing i {
  background: var(--v2-accent);
  animation: nook-eq 0.82s ease-in-out infinite;
}

.radio-eq.playing i:nth-child(1) { height: 7px; animation-delay: 0ms; }
.radio-eq.playing i:nth-child(2) { height: 13px; animation-delay: 150ms; }
.radio-eq.playing i:nth-child(3) { height: 9px; animation-delay: 290ms; }
.radio-eq.playing i:nth-child(4) { height: 6px; animation-delay: 110ms; }

@keyframes nook-eq {
  0%, 100% {
    transform: scaleY(0.45);
  }
  50% {
    transform: scaleY(1);
  }
}

.radio-copy {
  flex: 1;
  min-width: 0;
}

.radio-name {
  font-size: calc(12px * var(--hud-scale, 1));
  font-weight: 650;
  color: var(--v2-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.25;
}

.radio-sub {
  font-size: calc(9.5px * var(--hud-scale, 1));
  color: var(--v2-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.radio-transport {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.radio-vol-row {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--v2-secondary);
}

.vol-icon {
  flex-shrink: 0;
}

.radio-vol-slider {
  flex: 1;
  min-width: 0;
  height: 4px;
  accent-color: var(--v2-accent);
  cursor: pointer;
}

.vol-num {
  width: 26px;
  text-align: right;
  font-family: var(--font-mono);
  font-size: calc(9.5px * var(--hud-scale, 1));
  font-variant-numeric: tabular-nums;
  color: var(--v2-muted);
  flex-shrink: 0;
}

.radio-presets {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
}

.radio-preset-chip {
  height: calc(24px * var(--hud-scale, 1));
  padding: 0 4px;
  border-radius: 6px;
  border: 1px solid var(--v2-line-soft);
  background: var(--ui-well);
  color: var(--v2-secondary);
  font-family: inherit;
  font-size: calc(10.5px * var(--hud-scale, 1));
  font-weight: 550;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 110ms ease, color 110ms ease, border-color 110ms ease;
}

.radio-preset-chip:hover {
  background: var(--ui-hover);
  color: var(--v2-ink);
}

.radio-preset-chip.active {
  background: var(--v2-accent-soft);
  border-color: color-mix(in srgb, var(--v2-accent) 36%, transparent);
  color: var(--v2-accent);
  font-weight: 650;
}

@keyframes nook-pulse {
  0%, 100% {
    opacity: 0.45;
  }
  50% {
    opacity: 1;
  }
}
</style>
