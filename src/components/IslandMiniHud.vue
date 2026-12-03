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
  fileCount: number
}>()

const emit = defineEmits<{
  toggleTimer: []
  toggleRadio: []
  openFiles: []
  openPanel: []
}>()

const timerLabel = computed(() => {
  if (props.running) return props.phase === 'break' ? '暂停休息' : '暂停专注'
  if (props.hasActiveSession) return props.phase === 'break' ? '继续休息' : '继续专注'
  return '开始专注'
})
</script>

<template>
  <Transition name="hud-spring">
    <div
      v-if="visible"
      class="island-mini-hud"
      :style="{ '--hud-scale': scale }"
      role="toolbar"
      aria-label="灵动岛快捷控制"
    >
      <button
        type="button"
        class="hud-btn primary"
        :class="{ running }"
        @click.stop="emit('toggleTimer')"
      >
        <span class="hud-icon" aria-hidden="true">{{ running ? '❚❚' : '▶' }}</span>
        <span>{{ timerLabel }}</span>
      </button>

      <button
        type="button"
        class="hud-btn"
        :class="{ active: radioPlaying }"
        title="快速切换专注电台播放/暂停"
        @click.stop="emit('toggleRadio')"
      >
        <span class="hud-icon" aria-hidden="true">♪</span>
        <span>{{ radioPlaying ? '暂停' : '电台' }}</span>
      </button>

      <button
        type="button"
        class="hud-btn"
        :class="{ active: fileCount > 0 }"
        title="查看拖入灵动岛暂存的文件"
        @click.stop="emit('openFiles')"
      >
        <span>文件</span>
        <span v-if="fileCount > 0" class="hud-count">{{ fileCount }}</span>
      </button>

      <button
        type="button"
        class="hud-btn quiet"
        title="展开完整专注面板 (Alt+Space)"
        @click.stop="emit('openPanel')"
      >
        <span>面板</span>
      </button>
    </div>
  </Transition>
</template>

<style scoped>
.island-mini-hud {
  display: inline-flex;
  align-items: center;
  gap: calc(5px * var(--hud-scale, 1));
  padding: calc(4px * var(--hud-scale, 1)) calc(6px * var(--hud-scale, 1));
  border-radius: 999px;
  background: var(--island-shell-bg, var(--v2-shell));
  border: 1px solid var(--panel-shell-border);
  box-shadow: var(--island-shell-edge);
  backdrop-filter: blur(16px) saturate(1.15);
  -webkit-backdrop-filter: blur(16px) saturate(1.15);
  color: var(--v2-ink);
  font-family: var(--font-ui);
  transform-origin: center top;
}

.hud-btn {
  display: inline-flex;
  align-items: center;
  gap: calc(4px * var(--hud-scale, 1));
  height: calc(24px * var(--hud-scale, 1));
  padding: 0 calc(9px * var(--hud-scale, 1));
  border-radius: 999px;
  border: 1px solid transparent;
  background: var(--ui-well);
  color: var(--v2-ink);
  font-family: inherit;
  font-size: calc(11px * var(--hud-scale, 1));
  font-weight: 550;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease, transform 100ms ease;
}

.hud-btn:hover {
  background: var(--ui-hover);
  border-color: color-mix(in srgb, var(--v2-accent) 28%, var(--v2-line));
}

.hud-btn:active {
  transform: scale(0.95);
}

.hud-btn.primary {
  background: var(--v2-accent);
  color: var(--v2-on-accent);
  font-weight: 600;
}

.hud-btn.primary:hover {
  filter: brightness(1.06);
  border-color: transparent;
}

.hud-btn.primary.running {
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
  border-color: color-mix(in srgb, var(--v2-accent) 34%, transparent);
}

.hud-btn.active {
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
  border-color: color-mix(in srgb, var(--v2-accent) 26%, transparent);
}

.hud-btn.quiet {
  background: transparent;
  color: var(--v2-secondary);
}

.hud-btn.quiet:hover {
  background: var(--ui-well);
  color: var(--v2-ink);
}

.hud-icon {
  font-size: calc(9.5px * var(--hud-scale, 1));
  line-height: 1;
}

.hud-count {
  padding: 0 4px;
  border-radius: 999px;
  background: var(--v2-accent);
  color: var(--v2-on-accent);
  font-size: calc(9.5px * var(--hud-scale, 1));
  font-weight: 700;
  line-height: 1.35;
  font-variant-numeric: tabular-nums;
}

.hud-spring-enter-active {
  transition: opacity 180ms ease, transform 240ms cubic-bezier(0.2, 1.16, 0.34, 1);
}

.hud-spring-leave-active {
  transition: opacity 130ms ease, transform 150ms cubic-bezier(0.32, 0, 0.2, 1);
}

.hud-spring-enter-from,
.hud-spring-leave-to {
  opacity: 0;
  transform: translate3d(0, -6px, 0) scale(0.94);
}
</style>
