<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { TimerPhase } from '../composables/useTimer'
import type { IslandFilePreview } from '../composables/useFileShelf'
import { fileBadgeLabel } from '../composables/useFileShelf'

const props = defineProps<{
  scale: number
  phase: TimerPhase
  running: boolean
  hasActiveSession: boolean
  formattedTime: string
  progress: number
  activeTaskTitle?: string | null
  nextTaskTitle?: string | null
  todayPomodoros: number
  companionAvatarUrl: string
  companionName: string
  radioPlaying: boolean
  radioLoading?: boolean
  radioStationName?: string | null
  fileCount: number
  recentFiles: IslandFilePreview[]
  copiedFileId?: string | null
}>()

const emit = defineEmits<{
  toggleTimer: []
  skipTimer: []
  toggleRadio: []
  prevRadio: []
  nextRadio: []
  copyFile: [id: string]
  openFiles: []
  openRadio: []
  openPanel: []
}>()

const manualTab = ref<'files' | 'radio' | null>(null)

const activeTab = computed<'files' | 'radio'>(() => {
  if (manualTab.value) return manualTab.value
  if (props.radioPlaying || props.radioLoading) return 'radio'
  if (props.recentFiles.length > 0) return 'files'
  return 'files'
})

watch(() => props.radioPlaying, (playing) => {
  if (playing && manualTab.value === null) return
})

const focusKicker = computed(() => {
  if (props.running) return props.phase === 'break' ? '休息中' : '专注中'
  if (props.hasActiveSession) return props.phase === 'break' ? '休息已暂停' : '专注已暂停'
  return props.todayPomodoros > 0 ? `今日 ${props.todayPomodoros} 番茄` : '专注待命'
})

const focusTitle = computed(() => {
  if (props.hasActiveSession) return props.activeTaskTitle || '自由专注'
  return props.nextTaskTitle || '自由专注'
})

const progressPct = computed(() => `${Math.round(Math.max(0, Math.min(1, props.progress)) * 100)}%`)

const skipTooltip = computed(() =>
  props.phase === 'focus' ? '提前进入休息' : '结束当前休息',
)

const radioStatusText = computed(() => {
  if (props.radioLoading) return '正在连接音频流…'
  if (props.radioPlaying) return '正在播放'
  return '已暂停 · 点击收听'
})
</script>

<template>
  <div
    class="nook-card"
    :style="{ '--hud-scale': scale }"
    role="region"
    aria-label="灵动岛实时微卡"
    @click.stop
  >
    <!-- 左栏：专注 × 伙伴实景卡（点击卡片空白处直达完整面板） -->
    <div
      class="nook-pane nook-focus-pane"
      :class="{ 'is-running': running, 'is-break': phase === 'break' && hasActiveSession }"
      title="点击展开完整专注面板"
      @click.stop="emit('openPanel')"
    >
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
          <div class="focus-kicker">
            <span v-if="running" class="live-dot" aria-hidden="true" />
            <span>{{ focusKicker }}</span>
          </div>
          <div class="focus-title" :title="focusTitle">{{ focusTitle }}</div>
        </div>
      </div>

      <div class="focus-foot">
        <div class="clock-col">
          <span class="clock-readout">{{ formattedTime }}</span>
          <div v-if="hasActiveSession" class="clock-progress" aria-hidden="true">
            <span class="clock-progress-fill" :style="{ width: progressPct }" />
          </div>
          <span v-else class="clock-hint">点卡片开面板</span>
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

    <!-- 右栏：NotchNook 文件托盘 ⇄ BoringNotch 专注电台卡 -->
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
            :class="{ active: activeTab === 'radio' }"
            :aria-selected="activeTab === 'radio'"
            @click.stop="manualTab = 'radio'"
          >
            <span v-if="radioPlaying" class="ctx-live-dot" aria-hidden="true" />
            <span>电台</span>
          </button>
        </div>

        <button
          type="button"
          class="ctx-more"
          @click.stop="activeTab === 'files' ? emit('openFiles') : emit('openRadio')"
        >
          {{ activeTab === 'files' ? '全部 ›' : '切台 ›' }}
        </button>
      </div>

      <!-- 文件托盘实景：直接显示最近 2 个文件，点行即复制 CF_HDROP -->
      <div v-if="activeTab === 'files'" class="file-tray-body">
        <template v-if="recentFiles.length > 0">
          <button
            v-for="file in recentFiles"
            :key="file.id"
            type="button"
            class="file-tray-row"
            :class="{ 'is-copied': copiedFileId === file.id }"
            :title="`点击复制「${file.name}」，可直接 Ctrl+V 粘贴到微信 / 浏览器`"
            @click.stop="emit('copyFile', file.id)"
          >
            <span class="file-ext" :class="{ 'is-dir': file.isDir }">
              {{ fileBadgeLabel(file.ext, file.isDir) }}
            </span>
            <span class="file-name">{{ file.name }}</span>
            <span class="file-state">
              {{ copiedFileId === file.id ? '✓ 已复制' : '复制' }}
            </span>
          </button>
        </template>

        <button
          v-else
          type="button"
          class="file-empty-well"
          @click.stop="emit('openFiles')"
        >
          <span class="file-empty-title">拖文件到岛上暂存</span>
          <span class="file-empty-sub">点此查看剪贴板文件栏</span>
        </button>
      </div>

      <!-- 专注电台实景：电台名 + 实时律动条 + 上/播停/下 -->
      <div v-else class="radio-deck-body">
        <div class="radio-info-row">
          <div class="radio-eq" :class="{ playing: radioPlaying }" aria-hidden="true">
            <i /><i /><i /><i />
          </div>
          <div class="radio-copy">
            <div class="radio-name" :title="radioStationName || '专注电台'">
              {{ radioStationName || 'Code Radio' }}
            </div>
            <div class="radio-sub">{{ radioStatusText }}</div>
          </div>
        </div>

        <div class="radio-transport">
          <button
            type="button"
            class="circle-btn ghost sm"
            title="上一个电台"
            aria-label="上一个电台"
            @click.stop="emit('prevRadio')"
          >
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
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
            class="circle-btn ghost sm"
            title="下一个电台"
            aria-label="下一个电台"
            @click.stop="emit('nextRadio')"
          >
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M2.4 2.6L7.4 6L2.4 9.4V2.6Z" fill="currentColor" />
              <rect x="8.4" y="2.6" width="1.4" height="6.8" rx="0.5" fill="currentColor" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.nook-card {
  display: grid;
  grid-template-columns: 1.06fr 1fr;
  gap: calc(8px * var(--hud-scale, 1));
  width: 100%;
  height: 100%;
  padding: calc(9px * var(--hud-scale, 1));
  box-sizing: border-box;
  color: var(--v2-ink);
  font-family: var(--font-ui);
}

.nook-pane {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-width: 0;
  min-height: 0;
  padding: calc(8px * var(--hud-scale, 1)) calc(10px * var(--hud-scale, 1));
  border-radius: calc(13px * var(--hud-scale, 1));
  background: var(--v2-surface);
  border: 1px solid var(--v2-line-soft);
  box-shadow: inset 0 1px 0 var(--v2-specular);
  box-sizing: border-box;
}

.nook-focus-pane {
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease;
}

.nook-focus-pane:hover {
  border-color: color-mix(in srgb, var(--v2-accent) 28%, var(--v2-line));
}

.nook-focus-pane.is-running {
  border-color: color-mix(in srgb, var(--v2-accent) 34%, var(--v2-line));
}

.nook-focus-pane.is-break.is-running {
  border-color: color-mix(in srgb, var(--v2-break) 38%, var(--v2-line));
}

.focus-head {
  display: flex;
  align-items: center;
  gap: calc(8px * var(--hud-scale, 1));
  min-width: 0;
}

.pet-chip {
  width: calc(34px * var(--hud-scale, 1));
  height: calc(34px * var(--hud-scale, 1));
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
  width: calc(28px * var(--hud-scale, 1));
  height: calc(28px * var(--hud-scale, 1));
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
  gap: 1px;
}

.focus-kicker {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: calc(10px * var(--hud-scale, 1));
  font-weight: 600;
  color: var(--v2-secondary);
  line-height: 1.2;
}

.nook-focus-pane.is-running .focus-kicker {
  color: var(--v2-accent);
}

.nook-focus-pane.is-break.is-running .focus-kicker {
  color: var(--v2-break);
}

.live-dot {
  width: 5px;
  height: 5px;
  border-radius: 999px;
  background: currentColor;
  animation: nook-pulse 1.5s ease-in-out infinite;
}

@keyframes nook-pulse {
  0%, 100% {
    opacity: 0.45;
  }
  50% {
    opacity: 1;
  }
}

.focus-title {
  font-size: calc(12px * var(--hud-scale, 1));
  font-weight: 650;
  color: var(--v2-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.3;
}

.focus-foot {
  display: flex;
  align-items: flex-end;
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

.clock-readout {
  font-family: var(--font-mono);
  font-size: calc(17px * var(--hud-scale, 1));
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  color: var(--v2-ink);
}

.nook-focus-pane.is-running .clock-readout {
  color: var(--v2-accent);
}

.nook-focus-pane.is-break.is-running .clock-readout {
  color: var(--v2-break);
}

.clock-progress {
  width: 100%;
  height: 3px;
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

.clock-hint {
  font-size: calc(10px * var(--hud-scale, 1));
  color: var(--v2-muted);
  line-height: 1;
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

/* 右栏：文件托盘 ⇄ 电台 */
.context-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-shrink: 0;
}

.ctx-tabs {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 7px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
}

.ctx-tab {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: calc(18px * var(--hud-scale, 1));
  padding: 0 calc(7px * var(--hud-scale, 1));
  border-radius: 5px;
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

.ctx-more {
  padding: 0 2px;
  border: 0;
  background: transparent;
  color: var(--v2-secondary);
  font-family: inherit;
  font-size: calc(10.5px * var(--hud-scale, 1));
  font-weight: 550;
  white-space: nowrap;
  cursor: pointer;
  transition: color 120ms ease;
}

.ctx-more:hover {
  color: var(--v2-accent);
}

.file-tray-body {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: calc(4px * var(--hud-scale, 1));
  flex: 1;
  min-height: 0;
  margin-top: calc(5px * var(--hud-scale, 1));
}

.file-tray-row {
  display: flex;
  align-items: center;
  gap: calc(6px * var(--hud-scale, 1));
  width: 100%;
  height: calc(27px * var(--hud-scale, 1));
  padding: 0 calc(7px * var(--hud-scale, 1));
  border-radius: calc(8px * var(--hud-scale, 1));
  border: 1px solid var(--v2-line-soft);
  background: var(--ui-well);
  color: var(--v2-ink);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease, transform 90ms ease;
}

.file-tray-row:hover {
  background: var(--ui-hover);
  border-color: color-mix(in srgb, var(--v2-accent) 36%, var(--v2-line));
}

.file-tray-row:active {
  transform: scale(0.98);
}

.file-tray-row.is-copied {
  background: color-mix(in srgb, var(--v2-break) 15%, var(--ui-well));
  border-color: color-mix(in srgb, var(--v2-break) 42%, transparent);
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

.file-state {
  font-size: calc(10px * var(--hud-scale, 1));
  font-weight: 600;
  color: var(--v2-accent);
  opacity: 0;
  white-space: nowrap;
  flex-shrink: 0;
  transition: opacity 110ms ease;
}

.file-tray-row:hover .file-state,
.file-tray-row.is-copied .file-state {
  opacity: 1;
}

.file-tray-row.is-copied .file-state {
  color: var(--v2-break);
}

.file-empty-well {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  width: 100%;
  flex: 1;
  border-radius: calc(9px * var(--hud-scale, 1));
  border: 1px dashed var(--v2-line);
  background: transparent;
  font-family: inherit;
  cursor: pointer;
  transition: border-color 120ms ease, background-color 120ms ease;
}

.file-empty-well:hover {
  border-color: var(--v2-accent);
  background: var(--ui-well);
}

.file-empty-title {
  font-size: calc(11px * var(--hud-scale, 1));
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
  flex: 1;
  min-height: 0;
  margin-top: calc(5px * var(--hud-scale, 1));
}

.radio-info-row {
  display: flex;
  align-items: center;
  gap: calc(8px * var(--hud-scale, 1));
  min-width: 0;
}

.radio-eq {
  display: inline-flex;
  align-items: flex-end;
  justify-content: center;
  gap: 2px;
  width: calc(24px * var(--hud-scale, 1));
  height: calc(22px * var(--hud-scale, 1));
  padding: 4px 3px;
  border-radius: 6px;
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
.radio-eq.playing i:nth-child(2) { height: 12px; animation-delay: 150ms; }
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
  font-size: calc(11.5px * var(--hud-scale, 1));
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
  display: flex;
  align-items: center;
  justify-content: center;
  gap: calc(10px * var(--hud-scale, 1));
}
</style>
