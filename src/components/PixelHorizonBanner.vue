<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    dailyMinutes: number[]
    focusProgress?: number
    isDark?: boolean
    active?: boolean
    caption?: string
    /** 0-based index into dailyMinutes for the ridge peak that should be flagged */
    selectedIndex?: number | null
    /** Optional label for the flagged peak (caption / a11y only) */
    highlightLabel?: string
  }>(),
  {
    focusProgress: 0,
    isDark: false,
    active: false,
    caption: '',
    selectedIndex: null,
    highlightLabel: '',
  },
)

const LOGICAL_W = 360
const LOGICAL_H = 58
const HORIZON_Y = 42

// 4x4 Ordered Bayer Dithering Matrix (inspired by Crisp Pulse)
const BAYER_4X4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
]

// 11x8 pixel castle silhouette for peak focus day
const CASTLE_SPRITE = [
  '.#...#...#.',
  '.###.###.##',
  '..#######..',
  '..##.#.##..',
  '.#########.',
  '.##.###.##.',
  '.###.#.###.',
  '###########',
]

// 9x7 pixel sailboat sprite
const BOAT_SPRITE = [
  '....s....',
  '...ss....',
  '..sss.s..',
  '.ssss.ss.',
  '....m....',
  '.hhhhhhh.',
  '..hhhhh..',
]

// 6x6 pixel flag planted on the selected ridge peak
const FLAG_SPRITE = [
  'mffff.',
  'mfff..',
  'mff...',
  'm.....',
  'm.....',
  'm.....',
]

const canvasRef = ref<HTMLCanvasElement | null>(null)
let animTimer: number | null = null
let tickPhase = 0

function hash2d(x: number, y: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + 1442695041
  h = (h ^ (h >>> 13)) * 1274126177
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

function valueNoise(x: number, y: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const xf = x - xi
  const yf = y - yi
  const u = xf * xf * (3 - 2 * xf)
  const v = yf * yf * (3 - 2 * yf)
  const a = hash2d(xi, yi)
  const b = hash2d(xi + 1, yi)
  const c = hash2d(xi, yi + 1)
  const d = hash2d(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

function fbm(x: number, y: number): number {
  let sum = 0
  let amp = 0.5
  let freq = 1
  for (let i = 0; i < 4; i++) {
    sum += amp * valueNoise(x * freq, y * freq)
    freq *= 2.04
    amp *= 0.5
  }
  return sum
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function bayerQuantize(val: number, x: number, y: number, levels = 7): number {
  const step = 255 / levels
  const threshold = (BAYER_4X4[((y & 3) << 2) | (x & 3)] + 0.5) / 16 - 0.5
  const q = Math.round((val + threshold * step * 0.88) / step) * step
  return Math.max(0, Math.min(255, Math.round(q)))
}

function setPx(data: Uint8ClampedArray, x: number, y: number, r: number, g: number, b: number, a = 255) {
  if (x < 0 || x >= LOGICAL_W || y < 0 || y >= LOGICAL_H) return
  const i = (y * LOGICAL_W + x) * 4
  if (a >= 255) {
    data[i] = r
    data[i + 1] = g
    data[i + 2] = b
    data[i + 3] = 255
  } else {
    const k = a / 255
    data[i] = Math.round(data[i] * (1 - k) + r * k)
    data[i + 1] = Math.round(data[i + 1] * (1 - k) + g * k)
    data[i + 2] = Math.round(data[i + 2] * (1 - k) + b * k)
    data[i + 3] = 255
  }
}

function drawScene() {
  const canvas = canvasRef.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const img = ctx.createImageData(LOGICAL_W, LOGICAL_H)
  const data = img.data
  const dark = props.isDark

  // Palette: Daytime misty blue-cream vs Midnight deep slate-indigo
  const skyTop = dark ? [15, 22, 38] : [132, 166, 206]
  const skyMid = dark ? [24, 34, 56] : [180, 204, 226]
  const skyLow = dark ? [38, 48, 72] : [224, 232, 236]

  const waterTop = dark ? [18, 28, 48] : [116, 152, 188]
  const waterBot = dark ? [10, 16, 28] : [86, 122, 158]

  // 1. Sky + Water with 4x4 Ordered Bayer Dithering
  for (let y = 0; y < LOGICAL_H; y++) {
    for (let x = 0; x < LOGICAL_W; x++) {
      let r: number
      let g: number
      let b: number

      if (y < HORIZON_Y) {
        const t = y / HORIZON_Y
        if (t < 0.55) {
          const k = t / 0.55
          r = lerp(skyTop[0], skyMid[0], k)
          g = lerp(skyTop[1], skyMid[1], k)
          b = lerp(skyTop[2], skyMid[2], k)
        } else {
          const k = (t - 0.55) / 0.45
          r = lerp(skyMid[0], skyLow[0], k)
          g = lerp(skyMid[1], skyLow[1], k)
          b = lerp(skyMid[2], skyLow[2], k)
        }
        // Soft daytime clouds via fBm
        if (!dark && y > 3 && y < HORIZON_Y - 10) {
          const c = fbm(x * 0.028 + 3.1, y * 0.095 + 1.4)
          if (c > 0.62) {
            const cloudAmt = Math.min(1, (c - 0.62) * 3.8)
            r = lerp(r, 246, cloudAmt * 0.72)
            g = lerp(g, 247, cloudAmt * 0.72)
            b = lerp(b, 248, cloudAmt * 0.72)
          }
        }
        r = bayerQuantize(r, x, y, dark ? 9 : 8)
        g = bayerQuantize(g, x, y, dark ? 9 : 8)
        b = bayerQuantize(b, x, y, dark ? 9 : 8)
      } else {
        const t = (y - HORIZON_Y) / (LOGICAL_H - HORIZON_Y)
        r = lerp(waterTop[0], waterBot[0], t)
        g = lerp(waterTop[1], waterBot[1], t)
        b = lerp(waterTop[2], waterBot[2], t)
        // Subtle animated pixel water shimmer
        const wave = Math.sin(x * 0.14 + y * 1.1 + tickPhase * 0.8)
        if (wave > 0.88 && ((x + y + tickPhase) & 3) === 0) {
          r += dark ? 22 : 26
          g += dark ? 26 : 28
          b += dark ? 34 : 26
        }
        r = bayerQuantize(r, x, y, 8)
        g = bayerQuantize(g, x, y, 8)
        b = bayerQuantize(b, x, y, 8)
      }
      setPx(data, x, y, r, g, b)
    }
  }

  // 2. Night stars + dithered crescent moon (dark) or soft sun (light)
  if (dark) {
    for (let i = 0; i < 42; i++) {
      const sx = Math.floor(hash2d(i, 7) * (LOGICAL_W - 8)) + 4
      const sy = Math.floor(hash2d(i, 19) * (HORIZON_Y - 14)) + 3
      const twinkle = ((i + tickPhase) % 5) === 0 ? 150 : 235
      setPx(data, sx, sy, 238, 242, 255, twinkle)
    }
    const mx = 314
    const my = 13
    for (let dy = -6; dy <= 6; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
        const d1 = dx * dx + dy * dy
        const d2 = (dx - 3) * (dx - 3) + (dy + 1) * (dy + 1)
        if (d1 <= 20 && d2 > 14) {
          setPx(data, mx + dx, my + dy, 248, 242, 214)
        } else if (d1 <= 42 && (((mx + dx + my + dy) & 1) === 0)) {
          setPx(data, mx + dx, my + dy, 210, 220, 245, 36)
        }
      }
    }
  } else {
    const sx = 318
    const sy = 12
    for (let dy = -5; dy <= 5; dy++) {
      for (let dx = -5; dx <= 5; dx++) {
        const d = dx * dx + dy * dy
        if (d <= 12) setPx(data, sx + dx, sy + dy, 255, 248, 224)
        else if (d <= 28 && (((dx + dy) & 1) === 0)) setPx(data, sx + dx, sy + dy, 255, 245, 215, 70)
      }
    }
  }

  // 3. Build mountain ridge directly from dailyMinutes history
  const src = props.dailyMinutes.length > 0 ? props.dailyMinutes : [0, 15, 25, 10, 40, 55, 30, 20, 45, 25]
  const maxVal = Math.max(...src, 25)
  const ridgeHeights = new Float32Array(LOGICAL_W)
  let peakX = Math.floor(LOGICAL_W * 0.25)
  let peakH = 0

  for (let x = 0; x < LOGICAL_W; x++) {
    const pos = (x / (LOGICAL_W - 1)) * (src.length - 1)
    const idx = Math.floor(pos)
    const frac = pos - idx
    const v0 = src[idx] ?? 0
    const v1 = src[Math.min(src.length - 1, idx + 1)] ?? v0
    const smoothFrac = frac * frac * (3 - 2 * frac)
    const raw = lerp(v0, v1, smoothFrac)
    const norm = Math.sqrt(Math.max(0, raw) / maxVal)
    // Edge taper so ridge sits naturally inside the frame
    const edgeFade = Math.min(1, x / 18, (LOGICAL_W - 1 - x) / 18)
    const baseTerrain = 5 + fbm(x * 0.042, 2.5) * 6
    const h = (baseTerrain + norm * 24) * (0.45 + 0.55 * edgeFade)
    ridgeHeights[x] = h
    if (h > peakH && x > 20 && x < LOGICAL_W - 24) {
      peakH = h
      peakX = x
    }
  }

  // Far misty mountain layer
  const farColor = dark ? [29, 39, 59] : [142, 168, 194]
  for (let x = 0; x < LOGICAL_W; x++) {
    const farH = Math.round(7 + fbm(x * 0.024 + 9.2, 5.1) * 14)
    const topY = HORIZON_Y - farH
    for (let y = topY; y < HORIZON_Y; y++) {
      setPx(data, x, y, farColor[0], farColor[1], farColor[2])
    }
  }

  // Main data-driven ridge layer + subtle snow/rim highlight on ridge crest
  const nearTop = dark ? [44, 58, 84] : [104, 130, 158]
  const nearBot = dark ? [24, 34, 52] : [76, 102, 128]
  const crestHl = dark ? [98, 120, 158] : [178, 198, 218]

  for (let x = 0; x < LOGICAL_W; x++) {
    const h = Math.round(ridgeHeights[x])
    const topY = Math.max(8, HORIZON_Y - h)
    for (let y = topY; y < HORIZON_Y; y++) {
      const t = (y - topY) / Math.max(1, HORIZON_Y - topY)
      if (y === topY) {
        setPx(data, x, y, crestHl[0], crestHl[1], crestHl[2])
      } else {
        const r = bayerQuantize(lerp(nearTop[0], nearBot[0], t), x, y, 8)
        const g = bayerQuantize(lerp(nearTop[1], nearBot[1], t), x, y, 8)
        const b = bayerQuantize(lerp(nearTop[2], nearBot[2], t), x, y, 8)
        setPx(data, x, y, r, g, b)
      }
    }
  }

  // 4. Tiny pixel castle on peak focus day
  const hasAnyFocus = src.some(v => v > 0)
  if (hasAnyFocus) {
    const cx = Math.max(8, Math.min(LOGICAL_W - 18, peakX - 5))
    const cy = Math.max(2, HORIZON_Y - Math.round(peakH) - 7)
    for (let sy = 0; sy < CASTLE_SPRITE.length; sy++) {
      const row = CASTLE_SPRITE[sy]
      for (let sx = 0; sx < row.length; sx++) {
        if (row[sx] === '#') {
          const isLitWindow = sy === 3 && (sx === 3 || sx === 7)
          if (isLitWindow) setPx(data, cx + sx, cy + sy, dark ? 255 : 196, dark ? 224 : 112, dark ? 136 : 82)
          else if (dark) setPx(data, cx + sx, cy + sy, 206, 214, 232)
          else setPx(data, cx + sx, cy + sy, 250, 246, 236)
        }
      }
    }
  }

  // 5. Selected-day ridge peak: calm glow + crisp 6x6 flag
  const selIdx = props.selectedIndex
  if (selIdx !== null && selIdx !== undefined && Number.isInteger(selIdx) && selIdx >= 0 && selIdx < src.length) {
    const anchorX = src.length > 1
      ? Math.round((selIdx / (src.length - 1)) * (LOGICAL_W - 1))
      : Math.round(LOGICAL_W / 2)
    let flagX = Math.max(2, Math.min(LOGICAL_W - 3, anchorX))
    let flagH = ridgeHeights[flagX] ?? 0
    // Sit on the local crest so the flag reads as "planted", not floating
    for (let dx = -3; dx <= 3; dx++) {
      const x = flagX + dx
      if (x < 2 || x >= LOGICAL_W - 2) continue
      if (ridgeHeights[x] > flagH) {
        flagH = ridgeHeights[x]
        flagX = x
      }
    }
    const crestY = Math.max(8, HORIZON_Y - Math.round(flagH))
    const glowY = crestY - 2
    const glowColor = dark ? [255, 206, 138] : [255, 212, 140]
    // Subtle radial glow: radius 6px (<= 8px blur), alpha <= 40%
    for (let dy = -6; dy <= 6; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
        const dist = Math.hypot(dx, dy)
        if (dist > 6.5) continue
        const falloff = 1 - dist / 6.5
        setPx(data, flagX + dx, glowY + dy, glowColor[0], glowColor[1], glowColor[2], Math.round(falloff * 96))
      }
    }
    const flagTop = Math.max(0, crestY - FLAG_SPRITE.length)
    for (let sy = 0; sy < FLAG_SPRITE.length; sy++) {
      const row = FLAG_SPRITE[sy]
      for (let sx = 0; sx < row.length; sx++) {
        const ch = row[sx]
        if (ch === 'm') {
          setPx(data, flagX + sx, flagTop + sy, dark ? 214 : 96, dark ? 222 : 84, dark ? 236 : 76)
        } else if (ch === 'f') {
          setPx(data, flagX + sx, flagTop + sy, dark ? 240 : 214, dark ? 124 : 80, dark ? 104 : 64)
        }
      }
    }
  }

  // 6. Shoreline pines & warm town pin-lights
  for (let x = 4; x < LOGICAL_W - 4; x += 7) {
    if (hash2d(x, 41) > 0.42) {
      const treeH = 2 + (x % 3)
      for (let ty = 0; ty < treeH; ty++) {
        setPx(data, x, HORIZON_Y - 1 - ty, dark ? 22 : 52, dark ? 38 : 78, dark ? 44 : 76)
      }
    }
    if (dark && hash2d(x, 83) > 0.72) {
      setPx(data, x + 2, HORIZON_Y - 1, 255, 214, 128)
      setPx(data, x + 2, HORIZON_Y + 1, 255, 214, 128, 95)
    }
  }

  // 7. Focus-progress pixel sailboat on the lake
  const clampedProgress = Math.max(0, Math.min(1, props.focusProgress))
  const boatX = Math.round(28 + clampedProgress * (LOGICAL_W - 68))
  const bobOffset = props.active && (tickPhase & 1) === 1 ? -1 : 0
  const boatY = HORIZON_Y + 4 + bobOffset

  for (let sy = 0; sy < BOAT_SPRITE.length; sy++) {
    const row = BOAT_SPRITE[sy]
    for (let sx = 0; sx < row.length; sx++) {
      const ch = row[sx]
      if (ch === '.') continue
      if (ch === 's') {
        setPx(data, boatX + sx, boatY + sy, 250, 247, 240)
      } else if (ch === 'm') {
        setPx(data, boatX + sx, boatY + sy, 168, 132, 98)
      } else if (ch === 'h') {
        setPx(data, boatX + sx, boatY + sy, dark ? 214 : 178, dark ? 114 : 88, dark ? 86 : 68)
      }
    }
  }
  // Subtle wake reflection below sailboat
  for (let wx = 1; wx <= 7; wx++) {
    if (((wx + tickPhase) & 1) === 0) {
      setPx(data, boatX + wx, boatY + 8, 245, 245, 248, dark ? 70 : 105)
    }
  }

  ctx.putImageData(img, 0, 0)
}

function syncAnimationTimer() {
  if (animTimer !== null) {
    window.clearInterval(animTimer)
    animTimer = null
  }
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (props.active && !prefersReduced) {
    animTimer = window.setInterval(() => {
      tickPhase = (tickPhase + 1) % 60
      drawScene()
    }, 320)
  }
}

watch(
  () => [props.dailyMinutes, props.focusProgress, props.isDark, props.active, props.selectedIndex],
  () => {
    drawScene()
    syncAnimationTimer()
  },
  { deep: true },
)

onMounted(() => {
  drawScene()
  syncAnimationTimer()
})

onUnmounted(() => {
  if (animTimer !== null) {
    window.clearInterval(animTimer)
    animTimer = null
  }
})
</script>

<template>
  <figure class="pixel-horizon-banner" :class="{ 'is-dark': isDark }">
    <div v-if="caption" class="horizon-caption">
      <span class="horizon-dot" aria-hidden="true" />
      <span>{{ caption }}</span>
      <span v-if="highlightLabel" class="horizon-flag-label mono-num">{{ highlightLabel }}</span>
    </div>
    <canvas
      ref="canvasRef"
      class="horizon-canvas panel-backdrop"
      :width="LOGICAL_W"
      :height="LOGICAL_H"
      :aria-label="highlightLabel ? `像素专注风景带 · 已标记 ${highlightLabel}` : '像素专注风景带'"
    />
  </figure>
</template>

<style scoped>
.pixel-horizon-banner {
  margin: 0;
  border-radius: 12px;
  overflow: clip;
  border: 1px solid var(--v2-line);
  background: var(--glass-card-bg, var(--v2-surface));
  box-shadow: var(--glass-card-shadow, none);
}

.horizon-caption {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  font-size: 10.5px;
  color: var(--v2-muted);
  border-bottom: 1px solid var(--v2-line-soft);
  letter-spacing: 0.01em;
}

.horizon-dot {
  width: 5px;
  height: 5px;
  border-radius: 1px;
  background: var(--v2-accent);
  flex-shrink: 0;
}

.horizon-flag-label {
  margin-left: auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--v2-accent);
  font-size: 10px;
}

.horizon-canvas {
  display: block;
  width: 100%;
  height: 58px;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
}
</style>
