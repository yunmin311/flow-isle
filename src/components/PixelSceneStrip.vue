<script lang="ts">
export type PixelSceneVariant =
  | 'voyage'
  | 'rain'
  | 'city'
  | 'meadow'
  | 'courtyard'
  | 'calm-sea'
  | 'clouds'
  | 'sandbar'
</script>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

const props = withDefaults(defineProps<{
  variant: PixelSceneVariant
  isDark?: boolean
  active?: boolean
  progress?: number
  phase?: 'idle' | 'focus' | 'break'
  stageLevel?: number
  height?: number
  frameless?: boolean
  caption?: string
}>(), {
  isDark: false,
  active: false,
  progress: 0,
  phase: 'idle',
  stageLevel: 1,
  height: 40,
  frameless: false,
  caption: '',
})

const WIDTH = 360
const BAYER_4X4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
]

type RGB = readonly [number, number, number]
type Palette = readonly [skyTop: number, skyMid: number, skyLow: number, surfaceTop: number, surfaceBottom: number]

const PALETTES: Record<PixelSceneVariant, readonly [day: Palette, night: Palette]> = {
  voyage: [
    [0x84a6ce, 0xb4cce2, 0xe0e8ec, 0x7498bc, 0x567a9e],
    [0x0f1626, 0x182238, 0x263048, 0x121c30, 0x0a101c],
  ],
  rain: [
    [0x596d85, 0x75899b, 0xa6b5bd, 0x657d8f, 0x3f566d],
    [0x131c33, 0x27354f, 0x47556d, 0x293c53, 0x141e34],
  ],
  city: [
    [0x526080, 0x7b7898, 0xc0a1a3, 0x4b526f, 0x313950],
    [0x18182f, 0x302b46, 0x64506b, 0x292e49, 0x151b30],
  ],
  meadow: [
    [0x8db1c6, 0xbfd6d7, 0xe9e8cf, 0x97ac83, 0x6d9079],
    [0x131e31, 0x293d4a, 0x4a625e, 0x304c49, 0x1d3437],
  ],
  courtyard: [
    [0x89adca, 0xc1d5da, 0xefe5c1, 0x9bb086, 0x719274],
    [0x181e34, 0x343b52, 0x5a646c, 0x38514d, 0x243b3c],
  ],
  'calm-sea': [
    [0x9ab6cb, 0xc2d4df, 0xe5e9e4, 0x9cb7c7, 0x7095ad],
    [0x101b2f, 0x1f3149, 0x3e536a, 0x263f56, 0x111f35],
  ],
  clouds: [
    [0x7fa9d1, 0xadc8df, 0xe0e7e7, 0xc6d7e2, 0xe7e9e4],
    [0x151d38, 0x293856, 0x4a617e, 0x354968, 0x65758e],
  ],
  sandbar: [
    [0x9fbcc9, 0xcbdddf, 0xecece0, 0x99bcc0, 0x739da9],
    [0x16243a, 0x2b4155, 0x516875, 0x344e60, 0x203447],
  ],
}

const VOYAGE_PHASES: Record<'focus' | 'break', readonly [Palette, Palette]> = {
  focus: [
    [0x90abce, 0xc7cad7, 0xf4d8b5, 0x86a1b3, 0x637e9c],
    [0x161c32, 0x322b42, 0x77534e, 0x31334a, 0x171e32],
  ],
  break: [
    [0x879fb2, 0xb0c1bc, 0xe4d7a6, 0x829f9d, 0x5e828b],
    [0x14263a, 0x2b444c, 0x65745d, 0x2d4a4d, 0x172e39],
  ],
}

const BOAT = [
  '....s....',
  '...ss....',
  '..sss.p..',
  '.ssss.pp.',
  '....m....',
  '.hhhhhhh.',
  '..hhhhh..',
]

const LIGHTHOUSE = [
  '..r..',
  '.rrr.',
  '.rlr.',
  'rrrrr',
  '.www.',
  '.wrw.',
  '.rrr.',
  '.www.',
  'wwdww',
  'ddddd',
]

const CASTLE = [
  '..r.....r.....r..',
  '.rrr...rrr...rrr.',
  '.sss...sss...sss.',
  '.sls..sssss..sls.',
  '.sssssssssssssss.',
  '.ssslsssssslssss.',
  '.sssssssdsssssss.',
  'ssssssssddsssssss',
]

const PLANE = [
  '......pp',
  '..ppppp.',
  'pppppp..',
  '...p....',
]

const canvasRef = ref<HTMLCanvasElement | null>(null)
const logicalHeight = computed(() => Math.max(26, Math.min(58, Math.round(finiteOr(props.height, 40)))))
const displayHeight = computed(() => Math.max(0, finiteOr(props.height, 40)))
const stage = computed(() => Math.floor(clamp(finiteOr(props.stageLevel, 1), 0, 3)))

interface CityWindow {
  x: number
  y: number
  width: number
  color: number
}

interface Scene {
  base: ImageData
  frame: ImageData
  horizon: number
  celestialX: number
  stars: { x: number, y: number }[]
  windows: CityWindow[]
}

let scene: Scene | undefined
let interval: number | undefined
let motionPreference: MediaQueryList | undefined
let tick = 0

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function rgb(color: number): RGB {
  return [color >> 16, (color >> 8) & 255, color & 255]
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
}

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
  let amplitude = 0.5
  let frequency = 1
  for (let octave = 0; octave < 4; octave++) {
    sum += amplitude * valueNoise(x * frequency, y * frequency)
    frequency *= 2.04
    amplitude *= 0.5
  }
  return sum
}

function bayer(x: number, y: number): number {
  return (BAYER_4X4[((y & 3) << 2) | (x & 3)] + 0.5) / 16
}

function quantize(value: number, offset: number, step: number): number {
  return Math.round(Math.round((value + offset) / step) * step)
}

function dither(image: ImageData, x: number, y: number, color: RGB, levels: number) {
  const step = 255 / levels
  const offset = (bayer(x, y) - 0.5) * step * 0.88
  const index = (y * WIDTH + x) * 4
  image.data[index] = quantize(color[0], offset, step)
  image.data[index + 1] = quantize(color[1], offset, step)
  image.data[index + 2] = quantize(color[2], offset, step)
  image.data[index + 3] = 255
}

function pixel(image: ImageData, x: number, y: number, color: number, opacity = 1) {
  if (x < 0 || x >= WIDTH || y < 0 || y >= image.height) return
  const index = (y * WIDTH + x) * 4
  const data = image.data
  data[index] = lerp(data[index], color >> 16, opacity)
  data[index + 1] = lerp(data[index + 1], (color >> 8) & 255, opacity)
  data[index + 2] = lerp(data[index + 2], color & 255, opacity)
  data[index + 3] = 255
}

function rect(image: ImageData, x: number, y: number, width: number, height: number, color: number, opacity = 1) {
  for (let dy = 0; dy < height; dy++) {
    for (let dx = 0; dx < width; dx++) pixel(image, x + dx, y + dy, color, opacity)
  }
}

function sprite(image: ImageData, x: number, y: number, rows: string[], colors: Record<string, number>) {
  rows.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) {
      const color = colors[row[dx]]
      if (color !== undefined) pixel(image, x + dx, y + dy, color)
    }
  })
}

function drawAtmosphere({ base, horizon, celestialX }: Scene, palette: Palette) {
  const variant = props.variant
  const dark = props.isDark
  const [skyTop, skyMid, skyLow, surfaceTop, surfaceBottom] = palette.map(rgb)
  const overcast = variant === 'rain'
  const cloudSea = variant === 'clouds'
  const lightCloud = rgb(overcast ? (dark ? 0x657089 : 0xc0cad1) : 0xf6f7f8)
  const cloudTop = rgb(dark ? 0x8b9ebb : 0xf8f2e7)
  const cloudShade = rgb(dark ? 0x394b69 : 0x9cb8cf)
  const horizonTint = props.phase === 'focus' ? rgb(dark ? 0xa66950 : 0xfacc9c) : skyLow

  for (let y = 0; y < base.height; y++) {
    const sky = y < horizon
    const t = sky ? y / horizon : (y - horizon) / (base.height - horizon - 1)
    const row = sky
      ? (t < 0.55 ? mix(skyTop, skyMid, t / 0.55) : mix(skyMid, skyLow, (t - 0.55) / 0.45))
      : mix(surfaceTop, surfaceBottom, t)
    for (let x = 0; x < WIDTH; x++) {
      let color = row
      if (sky && (overcast || (!dark && variant !== 'city' && !cloudSea && y > 2 && t < 0.78))) {
        const noise = fbm(x * 0.028 + 3.1, y * 0.095 + 1.4)
        const coverage = overcast ? clamp((noise - 0.3) * 2.25, 0, 0.66) : clamp((noise - 0.58) * 3.8, 0, 0.72)
        color = mix(row, lightCloud, coverage)
      }
      if (cloudSea && y >= horizon - 8) {
        const depth = (y - horizon + 8) / (base.height - horizon + 7)
        const billow = fbm(x * 0.025 + 8.3, y * 0.12 + 5.1)
        const coverage = clamp((billow + depth * 0.48 - 0.5) * 4, 0, 1)
        const light = clamp((billow - 0.37) * 3.1 - depth * 0.26, 0, 1)
        color = mix(row, mix(cloudShade, cloudTop, light), coverage)
      }
      if (sky && variant === 'voyage' && props.phase !== 'idle') {
        const glow = (1 - Math.min(1, Math.abs(x - celestialX) / 170)) * t * t * 0.42
        color = mix(color, horizonTint, glow)
      }
      dither(base, x, y, color, sky && dark ? 9 : 8)
    }
  }
}

function drawCelestial({ base, celestialX, horizon, stars }: Scene) {
  const moon = props.isDark || props.variant === 'city'
  const cy = Math.max(6, Math.round(horizon * 0.29))
  if (moon) {
    for (let i = 0; i < 36; i++) {
      const x = 5 + Math.floor(hash2d(i, 7) * (WIDTH - 10))
      const y = 2 + Math.floor(hash2d(i, 19) * Math.max(2, Math.floor(horizon * 0.52) - 2))
      if (Math.abs(x - celestialX) > 8) stars.push({ x, y })
    }
  }
  for (let dy = -6; dy <= 6; dy++) {
    for (let dx = -6; dx <= 6; dx++) {
      const distance = dx * dx + dy * dy
      const cutout = (dx - 3) ** 2 + (dy + 1) ** 2
      const x = celestialX + dx
      const y = cy + dy
      if (moon && distance <= 20 && cutout > 14) pixel(base, x, y, 0xf8f2d6)
      else if (!moon && distance <= 12) pixel(base, x, y, 0xfff8e0)
      else if (distance <= (moon ? 42 : 28) && bayer(x, y) < 0.5) {
        pixel(base, x, y, moon ? 0xd2dcf5 : 0xfff5d7, moon ? 0.14 : 0.27)
      }
    }
  }
}

function drawWaterTexture(image: ImageData, horizon: number) {
  const light = props.isDark ? 0x829eb7 : 0xe6efed
  for (let y = horizon + 1; y < image.height; y++) {
    for (let x = (y * 11) % 19; x < WIDTH; x += 19) {
      const seed = hash2d(x, y)
      if (seed > 0.31) rect(image, x, y, 1 + Math.floor(seed * 4), 1, light, 0.08 + 0.13 * seed)
    }
  }
}

function drawGlow(image: ImageData, x: number, y: number, radius: number, strength: number) {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const falloff = 1 - Math.hypot(dx, dy) / (radius + 0.5)
      if (falloff > bayer(x + dx, y + dy) * 0.75) {
        pixel(image, x + dx, y + dy, 0xffcb79, falloff * strength)
      }
    }
  }
}

function drawHarbor({ base, horizon }: Scene) {
  const dark = props.isDark
  const island = dark ? 0x293d4a : 0x8ba4b4
  for (let x = 64; x < 151; x++) {
    const shape = Math.sin((x - 64) / 87 * Math.PI)
    const height = Math.round(shape * (2 + fbm(x * 0.047, 4.2) * 9))
    rect(base, x, horizon - height, 1, height, island)
  }

  const timber = dark ? 0x424453 : 0x77665c
  rect(base, 0, horizon + 2, 28, 2, timber)
  rect(base, 0, horizon + 1, 27, 1, dark ? 0x74747b : 0xb2957a)
  for (const x of [6, 16, 25]) rect(base, x, horizon, 1, 6, timber)
  rect(base, 14, horizon, 3, 1, dark ? 0xaaa899 : 0xe1c8a1)

  for (let x = 325; x < 356; x++) {
    const height = Math.round(1 + 2 * Math.sin((x - 325) * Math.PI / 31))
    rect(base, x, horizon - height, 1, height + 1, dark ? 0x39444d : 0x839691)
    pixel(base, x, horizon - height, dark ? 0x56666b : 0xb3b9a4)
  }
  const lampX = 338
  const lampY = horizon - 9
  const lit = dark || props.phase === 'break'
  if (lit) {
    for (let dx = 3; dx < 24; dx++) {
      const spread = Math.floor(dx / 10)
      for (let dy = -spread; dy <= spread; dy++) {
        const x = lampX - dx
        const y = lampY + dy
        if (bayer(x, y) < (dy === 0 ? 0.83 : 0.37)) {
          pixel(base, x, y, 0xffd68a, (24 - dx) / 66)
        }
      }
    }
    drawGlow(base, lampX, lampY, 3, 0.58)
  }
  sprite(base, lampX - 2, lampY - 2, LIGHTHOUSE, {
    r: dark ? 0xb36c68 : 0xb25c56,
    w: dark ? 0xd9d7ca : 0xf0e6d0,
    l: lit ? 0xffdc94 : 0x7f9eae,
    d: dark ? 0x4c4b55 : 0x837e73,
  })
}

function drawBoat(image: ImageData, horizon: number, moving: boolean) {
  const x = Math.round(lerp(24, 316, clamp(finiteOr(props.progress, 0), 0, 1)))
  const y = horizon + Math.round((image.height - horizon - 7) / 2) - (moving && (tick & 1) ? 1 : 0)
  sprite(image, x, y, BOAT, {
    s: 0xf8f3e6,
    p: props.isDark ? 0xc9d7e3 : 0xdce7e8,
    m: 0xb38b6f,
    h: props.isDark ? 0xd17b62 : 0xa75d4d,
  })
  if (moving) {
    rect(image, x - 2 - tick % 3, y + 6, 2 + (tick & 1), 1, 0xe9eeec, 0.54)
    pixel(image, x - 5, y + 7, 0xe9eeec, 0.28)
  }
}

function drawRainRidge({ base, horizon }: Scene) {
  for (let x = 0; x < WIDTH; x++) {
    const peak = Math.max(0, 1 - Math.abs((x - 76) / 52), 0.74 - Math.abs((x - 266) / 70))
    const far = Math.round((fbm(x * 0.023 + 4, 7.7) * 0.26 + peak * 0.28) * horizon)
    const near = Math.round(fbm(x * 0.041 + 7, 4.5) * horizon * 0.35)
    rect(base, x, horizon - far, 1, far, props.isDark ? 0x38465e : 0x8293a4)
    rect(base, x, horizon - near, 1, near, props.isDark ? 0x293750 : 0x63788c)
  }
}

function drawRain(image: ImageData, horizon: number) {
  const color = props.isDark ? 0xa6b5d5 : 0xd9e6eb
  const period = horizon + 6
  for (let i = 0; i < 63; i++) {
    const travel = Math.floor(hash2d(i, 13) * period) + tick * (1 + i % 2)
    const x = (WIDTH + Math.floor(hash2d(i, 27) * WIDTH) - travel % WIDTH) % WIDTH
    const y = (travel % period) - 3
    if (y < horizon) pixel(image, x, y, color, 0.48)
    if (y + 1 < horizon) pixel(image, x - 1, y + 1, color, 0.32)
    if (i % 4 === 0 && y + 2 < horizon) pixel(image, x - 2, y + 2, color, 0.16)
  }
  for (let i = 0; i < 21; i++) {
    const x = 5 + Math.floor(hash2d(i, 31) * (WIDTH - 10))
    const y = horizon + 1 + Math.floor(hash2d(i, 57) * (image.height - horizon - 1))
    const age = (i + tick) % 4
    if (age < 3) rect(image, x - (age & 1), y, age === 0 ? 2 : 3, 1, color, 0.5 - age * 0.14)
  }
}

function drawSkyline({ base, horizon, windows }: Scene) {
  const dark = props.isDark
  for (let x = 0; x < WIDTH; x += 9) {
    const height = 2 + Math.floor(hash2d(x, 17) * horizon * 0.37)
    rect(base, x, horizon - height - 2, 7 + x % 4, height + 2, dark ? 0x4b425b : 0x77758b)
    if (x % 5 === 0) pixel(base, x + 3, horizon - height, dark ? 0xa18b83 : 0xc0a497)
  }
  for (let x = -3; x < WIDTH;) {
    const seed = hash2d(x, 63)
    const width = 6 + Math.floor(seed * 12)
    const downtown = Math.max(0, 1 - Math.abs((x - 195) / 57), 0.8 - Math.abs((x - 57) / 43))
    const height = 3 + Math.floor((hash2d(x, 81) * 0.33 + downtown * 0.22) * horizon)
    const top = horizon - height
    const front = dark ? 0x23283e : 0x444862
    rect(base, x, top, width, height, front)
    rect(base, x + width - 2, top + 1, 2, height - 1, dark ? 0x2d324b : 0x535774)
    if (seed > 0.68) {
      rect(base, x + 2, top - 2, width - 4, 2, front)
      rect(base, x + Math.floor(width / 2), top - 5, 1, 3, front)
      pixel(base, x + Math.floor(width / 2), top - 5, 0xcc8c80, 0.76)
    } else if (seed < 0.42) {
      rect(base, x + 1, top - 1, width - 2, 1, front)
      rect(base, x + 2, top - 2, width - 4, 1, front)
    }
    for (let wy = top + 2; wy < horizon - 1; wy += 3) {
      for (let wx = x + 2; wx < x + width - 2; wx += 3) {
        const light = hash2d(wx, wy)
        if (light > 0.42) {
          windows.push({ x: wx, y: wy, width: seed > 0.62 ? 2 : 1, color: light > 0.87 ? 0xb0d9df : 0xf1c782 })
        }
      }
    }
    x += width + 1 + Math.floor(hash2d(x, 39) * 5)
  }
  rect(base, 0, horizon - 1, WIDTH, 1, dark ? 0x35354a : 0x686578)
}

function drawCityLights(image: ImageData, horizon: number, windows: CityWindow[]) {
  windows.forEach(({ x, y, width, color }, i) => {
    const flicker = i % 13 === 0 && (tick + i) % 17 < 2 ? 0.48 : 0.87
    rect(image, x, y, width, 1, color, flicker)
    const depth = horizon - y
    const reflectionY = horizon + 1 + (depth % Math.max(1, image.height - horizon - 2))
    if (depth < 5 || i % 4 === 0) {
      for (let dy = 0; dy < 4; dy++) {
        if ((tick + dy + i) % 4 !== 0) {
          rect(image, x + ((tick + dy) % 5 === 4 ? 1 : 0), reflectionY + dy, width, 1, color, flicker * (0.43 - dy * 0.08))
        }
      }
    }
  })
}

function drawPine(image: ImageData, x: number, ground: number, height: number, color: number, litSide: number) {
  pixel(image, x, ground, props.isDark ? 0x615449 : 0x937153)
  for (let row = 0; row < height - 1; row++) {
    const spread = Math.floor(row / 2)
    const y = ground - height + 1 + row
    rect(image, x - spread, y, spread * 2 + 1, 1, color)
    if (spread > 0) pixel(image, x - spread, y, litSide)
  }
}

function drawHills({ base, horizon }: Scene) {
  const dark = props.isDark
  const courtyard = props.variant === 'courtyard'
  const far = dark ? 0x425b61 : 0xa1b6a3
  const near = dark ? 0x314e4a : 0x829f7d
  const rim = dark ? 0x49665a : 0xa3b68a
  const grass = dark ? 0x547366 : 0xb4c198
  const farRidge = (x: number) => horizon - Math.round(horizon * (0.12 + fbm(x * 0.019 + 9.2, 5.1) * 0.42))
  const nearRidge = (x: number) => horizon - Math.round(
    horizon * (0.04 + 0.05 * Math.sin(x * 0.039) + 0.22 * Math.exp(-((x - 244) ** 2) / 2800)),
  )

  for (let x = 0; x < WIDTH; x++) {
    const farY = farRidge(x)
    const nearY = nearRidge(x)
    rect(base, x, farY, 1, nearY - farY + 1, far)
    const foot = Math.min(base.height, nearY + Math.round(base.height * 0.15))
    rect(base, x, nearY, 1, foot - nearY, near)
    pixel(base, x, nearY, rim)
    if (x % 5 < 2) pixel(base, x, foot - 1, near, 0.46)
  }

  if (!courtyard) {
    for (let x = 4; x < WIDTH; x += 7) {
      const seed = hash2d(x, 41)
      if (seed > 0.4) drawPine(base, x, nearRidge(x), 3 + Math.floor(seed * 4), dark ? 0x203934 : 0x476e5a, near)
    }
  }
  for (let x = 3; x < WIDTH; x += 3) {
    const y = base.height - 2 - Math.floor(hash2d(x, 75) * Math.max(1, base.height - nearRidge(x) - 5))
    const seed = hash2d(x, 98)
    if (seed > 0.24) rect(base, x, y, seed > 0.62 ? 2 : 1, 1, grass, 0.48)
    if (courtyard && seed > 0.78) {
      pixel(base, x, y - 1, seed > 0.91 ? (dark ? 0xefc384 : 0xf2df9f) : (dark ? 0xb592a7 : 0xdcb7a5))
    }
  }

  if (!courtyard || stage.value === 0) return
  const fence = dark ? 0x766955 : 0xa5835e
  const fenceTop = dark ? 0x9c8970 : 0xc6a77d
  const fenceY = base.height - 6
  for (const [start, end] of [[26, 90], [109, 141]]) {
    rect(base, start, fenceY, end - start + 1, 1, fenceTop)
    rect(base, start, fenceY + 2, end - start + 1, 1, fence)
    for (let x = start; x <= end; x += 8) {
      rect(base, x, fenceY - 1, 2, 5, fence)
      pixel(base, x, fenceY - 2, fenceTop)
    }
  }
  for (const x of [15, 99, 151, 321, 342]) {
    const y = nearRidge(x) + 5
    rect(base, x, y - 2, 1, 3, fence)
    rect(base, x - 1, y - 4, 3, 2, dark ? 0x5e8268 : 0x70966c)
    pixel(base, x, y - 5, rim)
  }

  if (stage.value >= 2) {
    for (const x of [48, 66, 175, 185, 204, 279, 293, 308]) {
      drawPine(base, x, nearRidge(x) + 1, 6 + x % 4, dark ? 0x223b3a : 0x456d5d, near)
    }
    for (const x of [22, 95, 146, 213, 313]) {
      const foot = base.height - 4 - x % 3
      rect(base, x, foot - 4, 1, 5, dark ? 0x76695e : 0x726a59)
      rect(base, x - 1, foot - 5, 3, 1, dark ? 0xa08862 : 0x8c7759)
      if (dark) drawGlow(base, x, foot - 5, 3, 0.53)
      pixel(base, x, foot - 5, 0xffd285)
    }
  }

  if (stage.value >= 3) {
    const x = 235
    const y = nearRidge(x + 8) - CASTLE.length + 2
    if (dark) drawGlow(base, x + 8, y + 4, 7, 0.19)
    sprite(base, x, y, CASTLE, {
      r: dark ? 0x71647b : 0x9e756d,
      s: dark ? 0xa9a4a6 : 0xe4d4ba,
      l: dark ? 0xffd58b : 0xe5a553,
      d: dark ? 0x615c6e : 0x99785f,
    })
  }
}

function drawMotes({ frame, horizon }: Scene) {
  for (let i = 0; i < 20; i++) {
    const x = (Math.floor(hash2d(i, 85) * WIDTH) + Math.floor(tick / 2) * (1 + i % 2)) % WIDTH
    const y = horizon - 5 + Math.floor(hash2d(i, 24) * (frame.height - horizon + 3))
      + Math.round(Math.sin(tick * 0.25 + i))
    const light = (1 + Math.sin(i * 2.4 + tick * 0.47)) / 2
    if (light > 0.28) pixel(frame, x, y, props.isDark ? 0xffce84 : 0xffedaa, light * 0.83)
  }
}

function drawCalmSea({ base, horizon }: Scene) {
  const buoyX = 99
  pixel(base, buoyX, horizon + 3, props.isDark ? 0xffd28b : 0xaf7767)
  rect(base, buoyX - 1, horizon + 4, 3, 1, props.isDark ? 0x8593a1 : 0x6d8494)
  pixel(base, buoyX, horizon + 6, 0xf0c393, 0.34)
}

function drawReflection({ frame, horizon, celestialX }: Scene) {
  const color = props.isDark ? 0xc4d5e5 : 0xf7e6c5
  for (let y = horizon; y < frame.height; y++) {
    const depth = y - horizon
    const span = 2 + Math.floor(depth * 0.82)
    const center = celestialX + Math.round(Math.sin(depth * 1.73 + tick * 0.34) * (1 + depth * 0.21))
    for (let dx = -span; dx <= span; dx++) {
      const falloff = 1 - Math.abs(dx) / (span + 1)
      if (bayer(center + dx, y) < falloff * 0.78) {
        pixel(frame, center + dx, y, color, falloff * (depth % 3 === 0 ? 0.66 : 0.28))
      }
    }
  }
}

function sandbarSurface(image: ImageData, horizon: number, dx: number) {
  const shape = Math.sin(Math.PI * dx / 113)
  const top = horizon + Math.round((image.height - horizon) * 0.32)
  const y = top + Math.round(Math.sin(dx * 0.042) * 2)
  const thickness = Math.max(1, Math.round(shape * (3 + fbm(dx * 0.062, 7.1) * 5)))
  return { y, thickness, shape }
}

function drawSandbar({ base, horizon }: Scene) {
  const dark = props.isDark
  for (let dx = 0; dx < 113; dx++) {
    const x = 109 + dx
    const { y, thickness, shape } = sandbarSurface(base, horizon, dx)
    pixel(base, x, y - 1, dark ? 0x809297 : 0xe8e0c7, shape * 0.7)
    rect(base, x, y, 1, thickness, dark ? 0x78878a : 0xded0af, Math.min(1, shape * 3))
    if (bayer(x, y + thickness - 1) < 0.6) pixel(base, x, y + thickness - 1, dark ? 0x596e77 : 0xb8ab91)
    if (bayer(x, y + thickness + 1) < 0.42) pixel(base, x, y + thickness + 1, dark ? 0x829ea9 : 0xe9e5d3, 0.54)
  }
  const shellY = sandbarSurface(base, horizon, 61).y + 1
  rect(base, 169, shellY + 1, 3, 1, dark ? 0xc3968f : 0xba8e79)
  pixel(base, 170, shellY, dark ? 0xe2baaa : 0xf3e1ca)
}

function drawTidalShimmer(image: ImageData, horizon: number) {
  for (let i = 0; i < 10; i++) {
    const dx = 5 + (i * 11 + Math.floor(tick / 2)) % 103
    const { y, thickness } = sandbarSurface(image, horizon, dx)
    const tide = 1 + Math.round((Math.sin(tick * 0.35 + i) + 1) / 2)
    rect(image, 109 + dx, y + thickness + tide, 2 + i % 3, 1, 0xe4ebe5, 0.24)
  }
}

function createScene(ctx: CanvasRenderingContext2D, height: number): Scene {
  const { variant, phase, isDark } = props
  const palette = variant === 'voyage' && phase !== 'idle' ? VOYAGE_PHASES[phase] : PALETTES[variant]
  const horizonRatio = variant === 'calm-sea' ? 0.72 : variant === 'clouds' ? 0.54 : 0.66
  const geometry: Scene = {
    base: ctx.createImageData(WIDTH, height),
    frame: ctx.createImageData(WIDTH, height),
    horizon: Math.round(height * horizonRatio),
    celestialX: variant === 'calm-sea' ? 219 : variant === 'city' ? 293 : 311,
    stars: [],
    windows: [],
  }

  drawAtmosphere(geometry, palette[isDark ? 1 : 0])
  if (variant !== 'rain') drawCelestial(geometry)
  if (variant !== 'meadow' && variant !== 'courtyard' && variant !== 'clouds') {
    drawWaterTexture(geometry.base, geometry.horizon)
  }

  // Keep stars behind the silhouettes, including skyline antennas and distant trees.
  const sky = geometry.stars.map(({ x, y }) => {
    const index = (y * WIDTH + x) * 4
    const data = geometry.base.data
    return [data[index], data[index + 1], data[index + 2]]
  })

  switch (variant) {
    case 'voyage': drawHarbor(geometry); break
    case 'rain': drawRainRidge(geometry); break
    case 'city': drawSkyline(geometry); break
    case 'meadow':
    case 'courtyard': drawHills(geometry); break
    case 'calm-sea': drawCalmSea(geometry); break
    case 'sandbar': drawSandbar(geometry); break
  }

  geometry.stars = geometry.stars.filter(({ x, y }, i) => {
    const index = (y * WIDTH + x) * 4
    return sky[i].every((channel, offset) => channel === geometry.base.data[index + offset])
  })
  return geometry
}

function drawFrame() {
  const canvas = canvasRef.value
  if (!canvas) return
  const height = logicalHeight.value
  if (canvas.width !== WIDTH) canvas.width = WIDTH
  if (canvas.height !== height) canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  scene ??= createScene(ctx, height)
  const { base, frame, horizon, stars, windows } = scene
  const moving = interval !== undefined
  frame.data.set(base.data)

  stars.forEach(({ x, y }, i) => {
    const brightness = (i + tick) % 11 < 2 ? 0.67 : 0.34 + (i % 5) * 0.055
    pixel(frame, x, y, 0xeef2ff, brightness)
  })

  switch (props.variant) {
    case 'voyage': drawBoat(frame, horizon, moving); break
    case 'rain': drawRain(frame, horizon); break
    case 'city': drawCityLights(frame, horizon, windows); break
    case 'meadow':
      if (moving) drawMotes(scene)
      break
    case 'courtyard':
      if (moving && stage.value >= 3) drawMotes(scene)
      break
    case 'calm-sea': drawReflection(scene); break
    case 'clouds': {
      const x = 139 + Math.round(Math.sin(tick * Math.PI / 90) * 18)
      const y = Math.max(3, Math.round(horizon * 0.34)) + Math.round(Math.sin(tick * Math.PI / 45))
      sprite(frame, x, y, PLANE, { p: props.isDark ? 0xc8d3e5 : 0xf4f0e4 })
      break
    }
    case 'sandbar':
      if (moving) drawTidalShimmer(frame, horizon)
      break
  }
  ctx.putImageData(frame, 0, 0)
}

function stopMotion() {
  if (interval === undefined) return
  window.clearInterval(interval)
  interval = undefined
  tick = 0
}

function syncMotion() {
  if (props.active && !motionPreference?.matches) {
    interval ??= window.setInterval(() => {
      tick++
      drawFrame()
    }, 240)
  } else {
    stopMotion()
  }
  drawFrame()
}

onMounted(() => {
  motionPreference = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  motionPreference?.addEventListener('change', syncMotion)
  syncMotion()

  const backgroundInputs = [() => props.variant, () => props.isDark, () => props.phase, stage, logicalHeight]
  watch(backgroundInputs, () => { scene = undefined }, { flush: 'sync' })
  watch(
    [...backgroundInputs, canvasRef, () => props.progress, () => props.active],
    syncMotion,
    { flush: 'post' },
  )
})

onUnmounted(() => {
  stopMotion()
  motionPreference?.removeEventListener('change', syncMotion)
})
</script>

<template>
  <canvas
    v-if="frameless"
    ref="canvasRef"
    class="scene-canvas scene-canvas--frameless"
    :width="WIDTH"
    :height="logicalHeight"
    :role="caption ? 'img' : undefined"
    :aria-label="caption || undefined"
    :aria-hidden="caption ? undefined : true"
  />
  <figure v-else class="pixel-scene-strip">
    <figcaption v-if="caption" class="scene-caption">{{ caption }}</figcaption>
    <canvas
      ref="canvasRef"
      class="scene-canvas"
      :width="WIDTH"
      :height="logicalHeight"
      :style="{ height: displayHeight + 'px' }"
      aria-hidden="true"
    />
  </figure>
</template>

<style scoped>
@reference "../styles.css";

.pixel-scene-strip {
  margin: 0;
  border-radius: 13px;
  border: 1px solid var(--v2-line-soft);
  background: var(--v2-surface);
  box-shadow: inset 0 1px 0 var(--v2-specular);
  overflow: hidden;
}

.scene-caption {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-bottom: 1px solid var(--v2-line-soft);
  color: var(--v2-muted);
  font-size: 10.5px;
  letter-spacing: 0.01em;
}

.scene-caption::before {
  content: '';
  width: 5px;
  height: 5px;
  flex: none;
  border-radius: 1px;
  background: var(--v2-accent);
}

.scene-canvas {
  display: block;
  width: 100%;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
}

.scene-canvas--frameless {
  height: 100%;
}
</style>
