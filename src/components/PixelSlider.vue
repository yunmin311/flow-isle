<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  modelValue: number
  min: number
  max: number
  step?: number
  size?: 'default' | 'compact'
  tone?: 'theme' | 'stage'
  ariaLabel?: string
  disabled?: boolean
}>(), {
  step: 1,
  size: 'default',
  tone: 'theme',
})

const emit = defineEmits<{
  'update:modelValue': [value: number]
  input: [value: number]
  change: [value: number]
  commit: [value: number]
}>()

const ratio = computed(() => {
  const { modelValue, min, max } = props
  const span = max - min
  if (!Number.isFinite(modelValue) || !Number.isFinite(span) || span <= 0) return 0
  return Math.min(1, Math.max(0, (modelValue - min) / span))
})

function onInput(event: Event) {
  const value = (event.currentTarget as HTMLInputElement).valueAsNumber
  emit('update:modelValue', value)
  emit('input', value)
}

function onChange(event: Event) {
  const value = (event.currentTarget as HTMLInputElement).valueAsNumber
  emit('change', value)
  emit('commit', value)
}

function onKeyup(event: KeyboardEvent) {
  emit('commit', (event.currentTarget as HTMLInputElement).valueAsNumber)
}
</script>

<template>
  <input
    class="pixel-slider"
    :class="{ compact: size === 'compact', stage: tone === 'stage' }"
    type="range"
    :min="min"
    :max="max"
    :step="step"
    :value="modelValue"
    :aria-label="ariaLabel"
    :disabled="disabled"
    :style="{ '--slider-ratio': ratio }"
    @input="onInput"
    @change="onChange"
    @keyup="onKeyup"
  />
</template>

<style scoped>
.pixel-slider {
  --thumb-w: 10px;
  --thumb-r: 5px;
  --thumb-h: 14px;
  --slider-segment-end: 10px;
  --slider-notch-end: 13px;
  --slider-fill-stop: calc(var(--thumb-r) + (100% - var(--thumb-w)) * var(--slider-ratio, 0.5));
  --slider-thumb-transition: transform 120ms ease;
  flex: 1;
  min-width: 0;
  display: block;
  align-self: center;
  margin: 0;
  padding: 0;
  border: 0;
  -webkit-appearance: none;
  appearance: none;
  height: 6px;
  border-radius: 2px;
  background-image:
    repeating-linear-gradient(
      90deg,
      transparent 0 var(--slider-segment-end),
      var(--pixel-slider-notch, var(--v2-surface)) var(--slider-segment-end) var(--slider-notch-end)
    ),
    linear-gradient(
      90deg,
      var(--pixel-slider-accent, var(--v2-accent)) 0 var(--slider-fill-stop),
      var(--pixel-slider-track-bg, color-mix(in srgb, var(--v2-ink) 12%, transparent)) var(--slider-fill-stop) 100%
    );
  cursor: pointer;
}

.pixel-slider.compact {
  --thumb-w: 8px;
  --thumb-r: 4px;
  --thumb-h: 12px;
  --slider-segment-end: 7px;
  --slider-notch-end: 9px;
  height: 5px;
}

.pixel-slider.stage {
  --pixel-slider-accent: #cf8e6d;
  --pixel-slider-track-bg: rgba(240, 242, 248, 0.16);
  --pixel-slider-notch: rgba(18, 22, 32, 0.72);
  width: 100%;
}

.pixel-slider:disabled {
  cursor: default;
  opacity: 0.5;
}

.pixel-slider:enabled:hover {
  --slider-thumb-scale: 1.08;
}

.pixel-slider:enabled:active {
  --slider-thumb-scale: 0.96;
}

.pixel-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: var(--thumb-w);
  height: var(--thumb-h);
  border-radius: 2px;
  box-sizing: border-box;
  margin: 0;
  background: var(--pixel-slider-accent, var(--v2-accent));
  border: 1px solid color-mix(in srgb, #000 18%, var(--pixel-slider-accent, var(--v2-accent)));
  box-shadow: var(--pixel-bevel-sm);
  transform: scale(var(--slider-thumb-scale, 1));
  transition: var(--slider-thumb-transition);
}

.pixel-slider::-moz-range-track {
  background: transparent;
}

.pixel-slider::-moz-range-thumb {
  width: var(--thumb-w);
  height: var(--thumb-h);
  border-radius: 2px;
  box-sizing: border-box;
  margin: 0;
  background: var(--pixel-slider-accent, var(--v2-accent));
  border: 1px solid color-mix(in srgb, #000 18%, var(--pixel-slider-accent, var(--v2-accent)));
  box-shadow: var(--pixel-bevel-sm);
  transform: scale(var(--slider-thumb-scale, 1));
  transition: var(--slider-thumb-transition);
}

@media (prefers-reduced-motion: reduce) {
  .pixel-slider {
    --slider-thumb-transition: none;
  }

  .pixel-slider:enabled:is(:hover, :active) {
    --slider-thumb-scale: 1;
  }
}
</style>
