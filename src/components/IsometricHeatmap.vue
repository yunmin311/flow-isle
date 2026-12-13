<script setup lang="ts">
import { computed, ref } from 'vue'

export interface IsoHeatmapPoint {
  date: string
  minutes: number
  pomodoros?: number
}

const props = withDefaults(
  defineProps<{
    data: IsoHeatmapPoint[]
    selectedDate?: string | null
  }>(),
  {
    selectedDate: null,
  },
)

const emit = defineEmits<{
  select: [date: string]
}>()

const hoveredDate = ref<string | null>(null)

// Organize chronological points into 12 weeks x 7 days (84 cells)
const normalizedCells = computed(() => {
  const map = new Map<string, IsoHeatmapPoint>()
  for (const item of props.data) {
    map.set(item.date, item)
  }

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  // Align end of grid to Saturday of current week
  const end = new Date(today)
  end.setDate(end.getDate() + (6 - end.getDay()))

  const weeks = 12
  const total = weeks * 7
  const cells: Array<{
    week: number
    day: number
    date: string
    minutes: number
    pomodoros: number
    isFuture: boolean
    isToday: boolean
  }> = []

  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const todayStr = fmt(today)

  for (let i = 0; i < total; i++) {
    const d = new Date(end)
    d.setDate(end.getDate() - (total - 1 - i))
    const dateStr = fmt(d)
    const found = map.get(dateStr)
    cells.push({
      week: Math.floor(i / 7),
      day: i % 7,
      date: dateStr,
      minutes: found?.minutes ?? 0,
      pomodoros: found?.pomodoros ?? 0,
      isFuture: d.getTime() > today.getTime(),
      isToday: dateStr === todayStr,
    })
  }
  return cells
})

const scaleMax = computed(() => {
  const vals = normalizedCells.value.map(c => c.minutes).filter(v => v > 0).sort((a, b) => a - b)
  if (vals.length === 0) return 60
  const p95 = vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.95))]
  return Math.max(30, p95 * 1.12)
})

// Isometric projection tuned for crisp 340-460px desktop panels (painter's order: back -> front)
const projected = computed(() => {
  const ox = 22
  const oy = 96
  const wx = 17.5
  const wy = 4.6
  const dx = 11.2
  const dy = -6.0
  const halfW = 7.4
  const halfH = 3.7

  // Painter's order: draw higher day (further back-top) first, lower week first
  const ordered = [...normalizedCells.value].sort((a, b) => {
    const depthA = a.week * 1.1 + (6 - a.day) * -1.0
    const depthB = b.week * 1.1 + (6 - b.day) * -1.0
    return depthA - depthB
  })

  return ordered.map((cell) => {
    const cx = ox + cell.week * wx + (6 - cell.day) * dx
    const cy = oy + cell.week * wy + (6 - cell.day) * dy
    const active = !cell.isFuture && cell.minutes > 0
    const h = active ? 6 + 34 * Math.sqrt(Math.min(1.15, cell.minutes / scaleMax.value)) : 0
    const intensity = active
      ? Math.min(4, Math.max(1, Math.ceil((cell.minutes / scaleMax.value) * 4)))
      : 0

    // Diamond base points (N, E, S, W)
    const bn = `${cx},${cy - halfH}`
    const be = `${cx + halfW},${cy}`
    const bs = `${cx},${cy + halfH}`
    const bw = `${cx - halfW},${cy}`

    // Extruded top face points
    const tn = `${cx},${cy - halfH - h}`
    const te = `${cx + halfW},${cy - h}`
    const ts = `${cx},${cy + halfH - h}`
    const tw = `${cx - halfW},${cy - h}`

    return {
      ...cell,
      active,
      h,
      intensity,
      basePoly: `${bn} ${be} ${bs} ${bw}`,
      topPoly: `${tn} ${te} ${ts} ${tw}`,
      leftPoly: `${tw} ${ts} ${bs} ${bw}`,
      rightPoly: `${ts} ${te} ${be} ${bs}`,
    }
  })
})

const activeReadout = computed(() => {
  const key = hoveredDate.value ?? props.selectedDate
  if (!key) return null
  return normalizedCells.value.find(c => c.date === key) ?? null
})
</script>

<template>
  <div class="iso-heatmap-wrap">
    <svg
      class="iso-svg"
      viewBox="0 0 310 156"
      role="img"
      aria-label="近 12 周 2.5D 专注体素热力图"
    >
      <g
        v-for="cell in projected"
        :key="cell.date"
        class="iso-cell"
        :class="[
          `level-${cell.intensity}`,
          {
            'is-future': cell.isFuture,
            'is-today': cell.isToday,
            'is-selected': selectedDate === cell.date,
            'is-hovered': hoveredDate === cell.date,
          },
        ]"
        @mouseenter="hoveredDate = cell.date"
        @mouseleave="hoveredDate = null"
        @click="!cell.isFuture && emit('select', cell.date)"
      >
        <template v-if="cell.active">
          <polygon :points="cell.leftPoly" class="face-left" />
          <polygon :points="cell.rightPoly" class="face-right" />
          <polygon :points="cell.topPoly" class="face-top" />
        </template>
        <template v-else>
          <polygon :points="cell.basePoly" class="face-wire" />
        </template>
      </g>
    </svg>

    <div class="iso-footer">
      <span v-if="activeReadout" class="iso-readout mono-num">
        {{ activeReadout.date }} · {{ activeReadout.minutes }} 分钟 · {{ activeReadout.pomodoros }} 番茄
      </span>
      <span v-else class="iso-readout">悬停或点击体素查看当日专注</span>

      <div class="iso-legend" aria-hidden="true">
        <span>少</span>
        <i class="lg l0" />
        <i class="lg l1" />
        <i class="lg l2" />
        <i class="lg l3" />
        <i class="lg l4" />
        <span>多</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.iso-heatmap-wrap {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
}

.iso-svg {
  width: 100%;
  height: auto;
  display: block;
  overflow: visible;
}

.iso-cell {
  cursor: pointer;
  transition: transform 140ms var(--pulse-ease-out, cubic-bezier(0.23, 1, 0.32, 1));
}

.iso-cell.is-future {
  cursor: default;
  opacity: 0.25;
}

.iso-cell:not(.is-future):hover,
.iso-cell.is-selected {
  transform: translateY(-2px);
}

.face-wire {
  fill: color-mix(in srgb, var(--v2-ink) 3%, transparent);
  stroke: var(--v2-line);
  stroke-width: 0.7;
}

.is-today .face-wire {
  stroke: var(--v2-accent);
  stroke-width: 1;
}

/* 4-tier voxel shading driven by theme --v2-accent */
.level-1 { --vx: color-mix(in srgb, var(--v2-accent) 44%, var(--v2-surface)); }
.level-2 { --vx: color-mix(in srgb, var(--v2-accent) 66%, var(--v2-surface)); }
.level-3 { --vx: color-mix(in srgb, var(--v2-accent) 84%, var(--v2-surface)); }
.level-4 { --vx: var(--v2-accent); }

.face-top {
  fill: color-mix(in srgb, var(--vx) 78%, #ffffff);
  stroke: color-mix(in srgb, var(--v2-ink) 16%, transparent);
  stroke-width: 0.5;
}

.face-left {
  fill: var(--vx);
  stroke: color-mix(in srgb, var(--v2-ink) 16%, transparent);
  stroke-width: 0.5;
}

.face-right {
  fill: color-mix(in srgb, var(--vx) 72%, #000000);
  stroke: color-mix(in srgb, var(--v2-ink) 18%, transparent);
  stroke-width: 0.5;
}

.is-selected .face-top,
.is-hovered .face-top {
  stroke: var(--v2-ink);
  stroke-width: 1;
}

.is-selected .face-left,
.is-selected .face-right {
  stroke: var(--v2-ink);
  stroke-width: 0.9;
}

.is-selected .face-wire {
  fill: color-mix(in srgb, var(--v2-accent) 18%, transparent);
  stroke: var(--v2-accent);
  stroke-width: 1.1;
}

.iso-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 10.5px;
  color: var(--v2-muted);
  padding: 2px 2px 0;
}

.iso-readout {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.iso-legend {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
}

.lg {
  width: 7px;
  height: 7px;
  border-radius: 1.5px;
  display: inline-block;
}

.lg.l0 { border: 1px solid var(--v2-line); background: transparent; }
.lg.l1 { background: color-mix(in srgb, var(--v2-accent) 40%, var(--v2-surface)); }
.lg.l2 { background: color-mix(in srgb, var(--v2-accent) 65%, var(--v2-surface)); }
.lg.l3 { background: color-mix(in srgb, var(--v2-accent) 85%, var(--v2-surface)); }
.lg.l4 { background: var(--v2-accent); }
</style>
