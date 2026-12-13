<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    /** 番茄数；传 null / 不传则不渲染番茄 */
    count?: number | null
    /** 10px 小号，否则 12px */
    compact?: boolean
    subtasksDone?: number
    subtasksTotal?: number
    title?: string
  }>(),
  {
    count: null,
    compact: false,
    subtasksDone: 0,
    subtasksTotal: 0,
    title: '',
  },
)

// Crisp Pulse inspired 10x10 character-matrix pixel tomato (same sprite as PixelTomatoRow)
const TOMATO_GRID = [
  '....GG....',
  '..gggGgg..',
  '.rrgrrgrr.',
  'rrhhrrrrrr',
  'rhhrrrrrrr',
  'rhrrrrrrrr',
  'rrrrrrrrrd',
  'rrrrrrrrdd',
  '.rrrrrrdd.',
  '..dddddd..',
] as const

interface PixelCell {
  x: number
  y: number
  kind: 'G' | 'g' | 'r' | 'h' | 'd'
}

const TOMATO_CELLS: PixelCell[] = []
TOMATO_GRID.forEach((row, y) => {
  for (let x = 0; x < row.length; x++) {
    const ch = row[x]
    if (ch !== '.') {
      TOMATO_CELLS.push({ x, y, kind: ch as PixelCell['kind'] })
    }
  }
})

const SEGMENTS = 3

const spriteSize = computed(() => (props.compact ? 10 : 12))
const showTomato = computed(() => props.count !== null && props.count !== undefined)
const safeCount = computed(() => Math.max(0, Math.floor(props.count ?? 0)))

const showSubtasks = computed(() => Math.max(0, Math.floor(props.subtasksTotal)) > 0)
const safeSubtasksTotal = computed(() => Math.max(1, Math.floor(props.subtasksTotal)))
const safeSubtasksDone = computed(() => Math.max(0, Math.floor(props.subtasksDone)))
const filledSegments = computed(() => {
  if (safeSubtasksDone.value <= 0) return 0
  return Math.min(SEGMENTS, Math.ceil((safeSubtasksDone.value / safeSubtasksTotal.value) * SEGMENTS))
})

const label = computed(() => {
  if (props.title) return props.title
  const parts: string[] = []
  if (showTomato.value) parts.push(`专注 ${safeCount.value} 次`)
  if (showSubtasks.value) parts.push(`子任务 ${safeSubtasksDone.value}/${safeSubtasksTotal.value}`)
  return parts.join(' · ')
})
</script>

<template>
  <span
    class="pixel-tomato-badge"
    :class="{ 'is-compact': compact }"
    role="img"
    :aria-label="label"
    :title="label"
  >
    <span v-if="showTomato" class="tomato-chip">
      <svg
        class="tomato-svg"
        :width="spriteSize"
        :height="spriteSize"
        viewBox="0 0 10 10"
        shape-rendering="crispEdges"
        aria-hidden="true"
      >
        <rect
          v-for="(cell, ci) in TOMATO_CELLS"
          :key="ci"
          :x="cell.x"
          :y="cell.y"
          width="1"
          height="1"
          :class="`t-${cell.kind}`"
        />
      </svg>
      <span class="tomato-count mono-num">{{ safeCount }}</span>
    </span>

    <span v-if="showSubtasks" class="subtask-chip">
      <span class="segment-bar" aria-hidden="true">
        <i
          v-for="n in SEGMENTS"
          :key="n"
          class="segment"
          :class="{ filled: n <= filledSegments }"
        />
      </span>
      <span class="subtask-count mono-num">{{ safeSubtasksDone }}/{{ safeSubtasksTotal }}</span>
    </span>
  </span>
</template>

<style scoped>
.pixel-tomato-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex-shrink: 0;
  color: var(--v2-muted);
  /* Ripe tomato palette, shared with PixelTomatoRow */
  --t-body: color-mix(in srgb, #de5340 82%, var(--v2-accent));
  --t-light: color-mix(in srgb, var(--t-body) 46%, #ffffff);
  --t-shade: color-mix(in srgb, var(--t-body) 72%, #000000);
  --t-leaf: #62ab5e;
  --t-leaf-dark: #3b743f;
}

.tomato-chip,
.subtask-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
}

.tomato-svg {
  display: block;
  flex-shrink: 0;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
}

.t-r { fill: var(--t-body); }
.t-h { fill: var(--t-light); }
.t-d { fill: var(--t-shade); }
.t-g { fill: var(--t-leaf); }
.t-G { fill: var(--t-leaf-dark); }

.tomato-count {
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: 0.02em;
}

.is-compact .tomato-count {
  font-size: 10px;
}

/* 3-segment pixel bar: 4×2px cells, 1px gap, no glow */
.segment-bar {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  flex-shrink: 0;
}

.segment {
  display: block;
  width: 4px;
  height: 2px;
  border-radius: 0;
  background: color-mix(in srgb, var(--v2-muted) 30%, transparent);
}

.segment.filled {
  background: var(--v2-accent);
}

.subtask-count {
  font-size: 10px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: 0.02em;
}
</style>
