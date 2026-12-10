<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  progress: number
  color: string
  scale: number
  radioPlaying?: boolean
  unreadCount?: number
}>()

const fillWidth = computed(() => `${Math.max(0, Math.min(1, props.progress)) * 100}%`)
const barHeight = computed(() => `${Math.max(2, 3 * props.scale)}px`)
const hasSignal = computed(() => Boolean(props.radioPlaying) || (props.unreadCount ?? 0) > 0)
</script>

<template>
  <div class="dock-strip" :style="{ '--strip-color': color }">
    <div class="track" :style="{ height: barHeight }">
      <div class="fill" :style="{ width: fillWidth, height: barHeight }" />
    </div>
    <span
      v-if="hasSignal"
      class="strip-signal"
      :class="{ 'is-radio': radioPlaying && !(unreadCount ?? 0) }"
      aria-hidden="true"
    />
  </div>
</template>

<style scoped>
.dock-strip {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
}

.track {
  width: 62%;
  border-radius: 999px;
  background: color-mix(in srgb, var(--strip-color) 18%, transparent);
  box-shadow: inset 0 1px 0 var(--v2-specular);
  overflow: hidden;
  display: flex;
  align-items: stretch;
  padding: 0 2px;
}

.fill {
  position: relative;
  border-radius: 1px;
  background-color: var(--strip-color);
  background-image:
    var(--bayer-dither-overlay),
    repeating-linear-gradient(
      90deg,
      transparent 0 4px,
      color-mix(in srgb, var(--v2-shell) 42%, transparent) 4px 5px
    );
  background-size: 4px 4px, auto;
  image-rendering: pixelated;
  transition: width 0.56s var(--pulse-ease-out, cubic-bezier(0.22, 1, 0.36, 1));
  min-width: 0;
}

.strip-signal {
  width: 4px;
  height: 4px;
  border-radius: 1px;
  background: var(--v2-accent);
  flex-shrink: 0;
  animation: strip-pulse 1.8s steps(2, end) infinite;
}

.strip-signal.is-radio {
  background: var(--v2-break);
}

@keyframes strip-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.32; }
}

@media (prefers-reduced-motion: reduce) {
  .strip-signal {
    animation: none;
  }
}
</style>
