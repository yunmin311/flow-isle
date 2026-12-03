<script setup lang="ts">
import { computed } from 'vue'
import type { TimerPhase } from '../composables/useTimer'

const props = defineProps<{
  visible: boolean
  scale: number
  phase: TimerPhase
  running: boolean
  hasActiveSession: boolean
  radioPlaying: boolean
  radioStationName?: string | null
  fileCount: number
  latestFileName?: string | null
  copiedFlash?: boolean
}>()

const emit = defineEmits<{
  toggleTimer: []
  skipTimer: []
  toggleRadio: []
  copyLatestFile: []
  openFiles: []
  openPanel: []
}>()

const timerLabel = computed(() => {
  if (props.running) return props.phase === 'break' ? '暂停' : '暂停'
  if (props.hasActiveSession) return '继续'
  return '开始专注'
})

const skipTooltip = computed(() =>
  props.phase === 'focus' ? '提前进入休息' : '结束当前休息',
)

const radioTooltip = computed(() =>
  props.radioPlaying
    ? `暂停专注电台${props.radioStationName ? ` · ${props.radioStationName}` : ''}`
    : '播放专注电台',
)

const latestCopyTooltip = computed(() =>
  props.latestFileName
    ? `一键复制最新文件「${props.latestFileName}」，可直接 Ctrl+V 粘贴`
    : '复制最新暂存文件',
)
</script>

<template>
  <Transition name="tray-focus">
    <div
      v-if="visible"
      class="island-morph-tray"
      :style="{ '--hud-scale': scale }"
      role="toolbar"
      aria-label="灵动岛一体快捷控制"
      @click.stop
    >
      <div class="tray-group">
        <button
          type="button"
          class="tray-btn primary"
          :class="{ running }"
          @click.stop="emit('toggleTimer')"
        >
          <span class="tray-icon" aria-hidden="true">{{ running ? '❚❚' : '▶' }}</span>
          <span>{{ timerLabel }}</span>
        </button>

        <button
          v-if="hasActiveSession"
          type="button"
          class="tray-btn icon-only"
          :title="skipTooltip"
          :aria-label="skipTooltip"
          @click.stop="emit('skipTimer')"
        >
          <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path d="M2.5 2.5L7.2 6L2.5 9.5V2.5Z" fill="currentColor" />
            <rect x="8.2" y="2.5" width="1.5" height="7" rx="0.6" fill="currentColor" />
          </svg>
        </button>
      </div>

      <button
        type="button"
        class="tray-btn"
        :class="{ active: radioPlaying }"
        :title="radioTooltip"
        @click.stop="emit('toggleRadio')"
      >
        <span v-if="radioPlaying" class="tray-eq" aria-hidden="true">
          <i /><i /><i />
        </span>
        <span v-else class="tray-icon" aria-hidden="true">♪</span>
        <span>{{ radioPlaying ? '暂停' : '电台' }}</span>
      </button>

      <div class="tray-file-group">
        <button
          type="button"
          class="tray-btn"
          :class="{ active: fileCount > 0 || copiedFlash, 'is-copied': copiedFlash }"
          :title="fileCount > 0 ? `查看 ${fileCount} 个暂存文件` : '拖文件到灵动岛暂存，或点击打开文件栏'"
          @click.stop="emit('openFiles')"
        >
          <span>{{ copiedFlash ? '已复制 ✓' : '文件' }}</span>
          <span v-if="fileCount > 0 && !copiedFlash" class="tray-count">{{ fileCount }}</span>
        </button>

        <button
          v-if="fileCount > 0 && !copiedFlash"
          type="button"
          class="tray-btn icon-only copy-chip"
          :title="latestCopyTooltip"
          aria-label="一键复制最新文件"
          @click.stop="emit('copyLatestFile')"
        >
          <svg width="11" height="11" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <rect x="4.5" y="4.5" width="7.2" height="7.2" rx="1.6" stroke="currentColor" stroke-width="1.4" />
            <path d="M9.5 4.5V3.4C9.5 2.74 8.96 2.2 8.3 2.2H3.4C2.74 2.2 2.2 2.74 2.2 3.4V8.3C2.2 8.96 2.74 9.5 3.4 9.5H4.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
          </svg>
        </button>
      </div>

      <button
        type="button"
        class="tray-btn icon-only expand-btn"
        title="展开完整专注面板"
        aria-label="展开完整专注面板"
        @click.stop="emit('openPanel')"
      >
        <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
          <path d="M4.2 5.4L7 8.4L9.8 5.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </div>
  </Transition>
</template>

<style scoped>
.island-morph-tray {
  display: flex;
  align-items: center;
  gap: calc(6px * var(--hud-scale, 1));
  width: 100%;
  height: calc(44px * var(--hud-scale, 1));
  padding: 0 calc(12px * var(--hud-scale, 1));
  border-top: 1px solid var(--v2-line-soft);
  color: var(--v2-ink);
  font-family: var(--font-ui);
  box-sizing: border-box;
  flex-shrink: 0;
}

.tray-group,
.tray-file-group {
  display: inline-flex;
  align-items: center;
  gap: calc(4px * var(--hud-scale, 1));
  flex-shrink: 0;
}

.tray-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: calc(4px * var(--hud-scale, 1));
  height: calc(26px * var(--hud-scale, 1));
  padding: 0 calc(10px * var(--hud-scale, 1));
  border-radius: 999px;
  border: 1px solid var(--v2-line);
  background: var(--ui-well);
  color: var(--v2-ink);
  font-family: inherit;
  font-size: calc(11.5px * var(--hud-scale, 1));
  font-weight: 550;
  line-height: 1;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease, transform 100ms ease;
}

.tray-btn:hover {
  background: var(--ui-hover);
  border-color: color-mix(in srgb, var(--v2-accent) 36%, var(--v2-line));
}

.tray-btn:active {
  transform: scale(0.95);
}

.tray-btn.icon-only {
  width: calc(26px * var(--hud-scale, 1));
  padding: 0;
  color: var(--v2-secondary);
}

.tray-btn.icon-only:hover {
  color: var(--v2-ink);
}

.tray-btn.primary {
  background: var(--v2-accent);
  border-color: transparent;
  color: var(--v2-on-accent);
  font-weight: 650;
}

.tray-btn.primary:hover {
  filter: brightness(1.06);
}

.tray-btn.primary.running {
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
  border-color: color-mix(in srgb, var(--v2-accent) 38%, transparent);
}

.tray-btn.active {
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
  border-color: color-mix(in srgb, var(--v2-accent) 30%, transparent);
}

.tray-btn.is-copied {
  background: color-mix(in srgb, var(--v2-break) 18%, var(--ui-well));
  color: var(--v2-break);
  border-color: color-mix(in srgb, var(--v2-break) 40%, transparent);
  font-weight: 650;
}

.tray-btn.copy-chip {
  color: var(--v2-accent);
  border-color: color-mix(in srgb, var(--v2-accent) 26%, var(--v2-line));
}

.tray-btn.expand-btn {
  margin-left: auto;
  background: transparent;
  border-color: transparent;
}

.tray-btn.expand-btn:hover {
  background: var(--ui-well);
  border-color: var(--v2-line-soft);
}

.tray-icon {
  font-size: calc(9.5px * var(--hud-scale, 1));
  line-height: 1;
}

.tray-count {
  padding: 0 5px;
  border-radius: 999px;
  background: var(--v2-accent);
  color: var(--v2-on-accent);
  font-size: calc(10px * var(--hud-scale, 1));
  font-weight: 700;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
}

.tray-eq {
  display: inline-flex;
  align-items: flex-end;
  gap: 1.5px;
  height: 10px;
}

.tray-eq i {
  display: block;
  width: 2px;
  border-radius: 1px;
  background: currentColor;
  animation: tray-eq-dance 0.85s ease-in-out infinite;
}

.tray-eq i:nth-child(1) {
  height: 5px;
  animation-delay: 0ms;
}

.tray-eq i:nth-child(2) {
  height: 9px;
  animation-delay: 160ms;
}

.tray-eq i:nth-child(3) {
  height: 6px;
  animation-delay: 320ms;
}

@keyframes tray-eq-dance {
  0%, 100% {
    transform: scaleY(0.5);
  }
  50% {
    transform: scaleY(1);
  }
}

.tray-focus-enter-active {
  transition:
    opacity 200ms cubic-bezier(0.22, 1, 0.36, 1) 45ms,
    transform 240ms cubic-bezier(0.22, 1.08, 0.36, 1) 40ms,
    filter 220ms ease 45ms;
}

.tray-focus-leave-active {
  transition:
    opacity 100ms ease,
    transform 120ms ease;
}

.tray-focus-enter-from {
  opacity: 0;
  transform: translate3d(0, -5px, 0);
  filter: blur(4px);
}

.tray-focus-leave-to {
  opacity: 0;
  transform: translate3d(0, -3px, 0);
}
</style>
