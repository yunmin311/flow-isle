<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    completed: number
    target?: number
    active?: boolean
    phase?: 'focus' | 'break'
    size?: number
  }>(),
  {
    target: 8,
    active: false,
    phase: 'focus',
    size: 18,
  },
)

// Crisp Pulse inspired 10x10 character-matrix pixel tomato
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

const clampedTarget = computed(() => Math.min(12, Math.max(4, Math.round(props.target))))
const safeCompleted = computed(() => Math.max(0, Math.floor(props.completed)))

const slots = computed(() => {
  const total = Math.max(clampedTarget.value, safeCompleted.value + (props.active ? 1 : 0))
  const visible = Math.min(12, total)
  return Array.from({ length: visible }, (_, idx) => {
    if (idx < safeCompleted.value) return 'done' as const
    if (idx === safeCompleted.value && props.active) {
      return props.phase === 'break' ? ('active-break' as const) : ('active-focus' as const)
    }
    return 'pending' as const
  })
})

const tooltipText = computed(() =>
  `今日已完成 ${safeCompleted.value} / ${clampedTarget.value} 个番茄${props.active ? (props.phase === 'break' ? ' · 休息中' : ' · 正在专注') : ''}`,
)
</script>

<template>
  <div
    class="pixel-tomato-row"
    role="img"
    :aria-label="tooltipText"
    :title="tooltipText"
  >
    <span
      v-for="(state, idx) in slots"
      :key="idx"
      class="tomato-slot"
      :class="`is-${state}`"
    >
      <svg
        class="tomato-svg"
        :width="size"
        :height="size"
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
    </span>
    <span class="tomato-ratio mono-num">{{ safeCompleted }}/{{ clampedTarget }}</span>
  </div>
</template>

<style scoped>
.pixel-tomato-row {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  flex-wrap: nowrap;
}

.tomato-slot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: transform 160ms var(--pulse-ease-out, cubic-bezier(0.23, 1, 0.32, 1));
}

.tomato-svg {
  display: block;
  image-rendering: pixelated;
}

/* Completed ripe tomato */
.is-done {
  --t-body: color-mix(in srgb, #de5340 82%, var(--v2-accent));
  --t-light: color-mix(in srgb, var(--t-body) 46%, #ffffff);
  --t-shade: color-mix(in srgb, var(--t-body) 72%, #000000);
  --t-leaf: #62ab5e;
  --t-leaf-dark: #3b743f;
}

/* Active focusing tomato (warm amber-coral ripening) */
.is-active-focus {
  --t-body: color-mix(in srgb, #e68a40 84%, var(--v2-alert));
  --t-light: color-mix(in srgb, var(--t-body) 48%, #ffffff);
  --t-shade: color-mix(in srgb, var(--t-body) 74%, #000000);
  --t-leaf: #79bc62;
  --t-leaf-dark: #457e40;
  animation: tomato-ripen 2.2s steps(2, end) infinite;
}

/* Active break tomato (fresh sprout green) */
.is-active-break {
  --t-body: color-mix(in srgb, #74b868 82%, var(--v2-break));
  --t-light: color-mix(in srgb, var(--t-body) 50%, #ffffff);
  --t-shade: color-mix(in srgb, var(--t-body) 74%, #000000);
  --t-leaf: #5ea35c;
  --t-leaf-dark: #376b3b;
  animation: tomato-ripen 2.2s steps(2, end) infinite;
}

/* Unripe ghost silhouette */
.is-pending {
  --t-body: color-mix(in srgb, var(--v2-muted) 32%, transparent);
  --t-light: color-mix(in srgb, var(--v2-muted) 20%, transparent);
  --t-shade: color-mix(in srgb, var(--v2-muted) 42%, transparent);
  --t-leaf: color-mix(in srgb, var(--v2-muted) 28%, transparent);
  --t-leaf-dark: color-mix(in srgb, var(--v2-muted) 38%, transparent);
}

.t-r { fill: var(--t-body); }
.t-h { fill: var(--t-light); }
.t-d { fill: var(--t-shade); }
.t-g { fill: var(--t-leaf); }
.t-G { fill: var(--t-leaf-dark); }

.tomato-ratio {
  margin-left: 3px;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--v2-muted);
  letter-spacing: 0.02em;
  flex-shrink: 0;
}

@keyframes tomato-ripen {
  0%, 100% { transform: translateY(0); opacity: 1; }
  50% { transform: translateY(-1px); opacity: 0.84; }
}

@media (prefers-reduced-motion: reduce) {
  .is-active-focus,
  .is-active-break {
    animation: none;
  }
}
</style>
