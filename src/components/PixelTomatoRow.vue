<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    completed: number
    target?: number
    active?: boolean
    phase?: 'focus' | 'break'
    breakKind?: 'short' | 'long'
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

// 目标值直接支持用户配置的 1..24（不再强制抬到 4 个起）
const clampedTarget = computed(() => {
  const raw = Number(props.target)
  return Number.isFinite(raw) ? Math.min(24, Math.max(1, Math.round(raw))) : 8
})
const safeCompleted = computed(() => Math.max(0, Math.floor(props.completed)))
const harvestingIdx = ref(-1)
const HARVEST_DURATION = 560
let harvestTimer: ReturnType<typeof setTimeout> | undefined

watch(safeCompleted, (next, prev) => {
  clearTimeout(harvestTimer)
  harvestingIdx.value = next > prev ? next - 1 : -1
  if (next > prev) {
    harvestTimer = setTimeout(() => {
      harvestingIdx.value = -1
    }, HARVEST_DURATION)
  }
})

onUnmounted(() => clearTimeout(harvestTimer))

const MAX_ICONS_PER_ROW = 12

type SlotState = 'done' | 'active-focus' | 'active-break' | 'pending'

const rows = computed(() => {
  const total = Math.max(clampedTarget.value, safeCompleted.value + (props.active ? 1 : 0))
  if (total <= MAX_ICONS_PER_ROW) return [buildSlots(0, total)]
  // 目标 > 12：均分成多行紧凑排列，每行不超过 12 个，宽度不超过 340px 面板
  const rowCount = Math.ceil(total / MAX_ICONS_PER_ROW)
  const perRow = Math.ceil(total / rowCount)
  const result: SlotState[][] = []
  for (let start = 0; start < total; start += perRow) {
    result.push(buildSlots(start, Math.min(perRow, total - start)))
  }
  return result
})

const isWrapped = computed(() => rows.value.length > 1)
const iconSize = computed(() => (isWrapped.value ? Math.max(12, Math.round(props.size * 0.82)) : props.size))

function buildSlots(start: number, count: number): SlotState[] {
  return Array.from({ length: count }, (_, offset) => {
    const idx = start + offset
    if (idx < safeCompleted.value) return 'done'
    if (idx === safeCompleted.value && props.active) {
      return props.phase === 'break' ? 'active-break' : 'active-focus'
    }
    return 'pending'
  })
}

const tooltipText = computed(() =>
  `今日已完成 ${safeCompleted.value} / ${clampedTarget.value} 个番茄${props.active ? (props.phase === 'break' ? ' · 休息中' : ' · 正在专注') : ''}`,
)
</script>

<template>
  <div
    class="pixel-tomato-row"
    :class="{ 'is-wrapped': isWrapped }"
    role="img"
    :aria-label="tooltipText"
    :title="tooltipText"
  >
    <span
      v-for="(row, rowIndex) in rows"
      :key="rowIndex"
      class="tomato-row-line"
    >
      <span
        v-for="(state, idx) in row"
        :key="idx"
        class="tomato-slot"
        :class="[
          `is-${state}`,
          {
            'is-long-break': state === 'active-break' && breakKind === 'long',
            'is-harvesting': harvestingIdx === rowIndex * rows[0]!.length + idx,
          },
        ]"
      >
        <svg
          class="tomato-svg"
          :width="iconSize"
          :height="iconSize"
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
  max-width: 100%;
  flex-wrap: nowrap;
}

.tomato-row-line {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

/* 目标 > 12：多行紧凑排列，完成度读数独占一行，避免 340px 面板下横向溢出 */
.pixel-tomato-row.is-wrapped {
  flex-direction: column;
  gap: 3px;
}

.pixel-tomato-row.is-wrapped .tomato-row-line {
  gap: 3px;
  justify-content: center;
}

.pixel-tomato-row.is-wrapped .tomato-ratio {
  margin-left: 0;
}

.tomato-slot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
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
}

/* Active break tomato (fresh sprout green) */
.is-active-break {
  --t-body: color-mix(in srgb, #74b868 82%, var(--v2-break));
  --t-light: color-mix(in srgb, var(--t-body) 50%, #ffffff);
  --t-shade: color-mix(in srgb, var(--t-body) 74%, #000000);
  --t-leaf: #5ea35c;
  --t-leaf-dark: #376b3b;
}

.is-active-break.is-long-break {
  --t-body: var(--long-break-color, var(--break-color));
}

.is-harvesting {
  transform-origin: center bottom;
  animation: tomato-harvest 560ms cubic-bezier(0.22, 1, 0.36, 1);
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

@keyframes tomato-harvest {
  0%, 100% { transform: translateY(0) scale(1); }
  28% { transform: translateY(-4px) scale(0.98, 1.04); }
  60% { transform: translateY(0) scale(1.04, 0.94); }
  82% { transform: translateY(0) scale(0.99, 1.01); }
}

@media (prefers-reduced-motion: reduce) {
  .is-harvesting {
    animation: none;
  }
}
</style>
