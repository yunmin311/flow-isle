<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { invoke } from '@tauri-apps/api/core'

interface BackdropCaptureResult {
  width: number
  height: number
  rgba_base64: string
  unchanged?: boolean
  capture_excluded?: boolean
}

type CaptureRect = { x: number; y: number; width: number; height: number }
type CaptureOptions = { force?: boolean; maxDim?: number }
type CaptureStatus = 'updated' | 'unchanged' | 'unsupported' | 'error'

const props = withDefaults(
  defineProps<{
    glassMode: 'bright' | 'frost' | 'acrylic'
    colorMode: 'light' | 'dark'
    opacity: number
    radius?: number
    refractionEnabled?: boolean
    live?: boolean
    captureTrigger?: number
    tintHex?: string
    accentHex?: string
  }>(),
  {
    radius: 22,
    refractionEnabled: true,
    live: false,
    captureTrigger: 0,
    tintHex: '#1c1815',
    accentHex: '#cf8e6d',
  },
)

const canvasRef = ref<HTMLCanvasElement | null>(null)
const hasTexture = ref(false)
const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
const refractionActive = computed(() => props.refractionEnabled && (!isTauri || props.opacity < 0.995))

let gl: WebGL2RenderingContext | null = null
let program: WebGLProgram | null = null
let texture: WebGLTexture | null = null
let vao: WebGLVertexArrayObject | null = null
let resizeObserver: ResizeObserver | null = null
let captureInFlight: Promise<CaptureStatus> | null = null
let releaseInFlight: Promise<void> | null = null
let liveTimer: number | null = null
let liveTickInFlight = false
let liveCaptureSupported = true
let idleStreak = 0
let disposed = false
let texWidth = 0
let texHeight = 0

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);
out vec2 v_uv;
void main() {
  vec2 p = POS[gl_VertexID];
  v_uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`

// Optical Liquid Glass Shader (Bubai LiquidMorph / LiquidClock recipe):
// - Rounded-rect SDF mask for razor-sharp corners (zero DWM square-corner leak)
// - Nonlinear perimeter refraction band curving desktop backdrop inward
// - Subtle perimeter RGB chromatic dispersion (never muddies center text)
// - 13-tap Gaussian disc blur scaled by glassMode (bright / frost / acrylic)
// - Edge color bleed + 135-degree directional specular rim catchlight
const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_tex;
uniform vec2 u_resolution;
uniform float u_radius;
uniform float u_blurPx;
uniform float u_refractStrength;
uniform float u_dispersion;
uniform float u_rimStrength;
uniform float u_tintAlpha;
uniform float u_isDark;
uniform vec3 u_tint;
uniform vec3 u_accent;

float sdRoundRect(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

vec2 sdRoundRectGrad(vec2 p, vec2 b, float r) {
  float eps = 1.0;
  float dx = sdRoundRect(p + vec2(eps, 0.0), b, r) - sdRoundRect(p - vec2(eps, 0.0), b, r);
  float dy = sdRoundRect(p + vec2(0.0, eps), b, r) - sdRoundRect(p - vec2(0.0, eps), b, r);
  vec2 g = vec2(dx, dy);
  float len = length(g);
  return len > 1e-4 ? g / len : vec2(0.0);
}

vec3 sampleBlur(vec2 uv, vec2 pxStep) {
  vec3 acc = texture(u_tex, clamp(uv, 0.002, 0.998)).rgb * 0.16;
  const vec2 OFFSETS[12] = vec2[12](
    vec2( 1.0,  0.0), vec2(-1.0,  0.0), vec2( 0.0,  1.0), vec2( 0.0, -1.0),
    vec2( 0.707,  0.707), vec2(-0.707,  0.707), vec2( 0.707, -0.707), vec2(-0.707, -0.707),
    vec2( 1.85,  0.65), vec2(-1.85, -0.65), vec2(-0.65,  1.85), vec2( 0.65, -1.85)
  );
  for (int i = 0; i < 12; i++) {
    float w = i < 4 ? 0.095 : (i < 8 ? 0.075 : 0.04);
    vec2 suv = clamp(uv + OFFSETS[i] * pxStep, 0.002, 0.998);
    acc += texture(u_tex, suv).rgb * w;
  }
  return acc;
}

void main() {
  // Flip Y because Win32 top-down DIB has y=0 at top, WebGL v_uv.y=0 at bottom
  vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y);
  vec2 px = uv * u_resolution;
  vec2 halfSize = u_resolution * 0.5;
  vec2 p = px - halfSize;

  float dist = sdRoundRect(p, halfSize - vec2(0.5), u_radius);
  float shapeMask = 1.0 - smoothstep(-0.75, 0.75, dist);
  if (shapeMask <= 0.001) discard;

  // Distance inward from outer glass edge (0 at perimeter -> positive inside)
  float insetDist = max(0.0, -dist);
  float rimBand = 1.0 - smoothstep(0.0, 18.0, insetDist);
  float rimCurve = rimBand * rimBand;

  vec2 normal = sdRoundRectGrad(p, halfSize - vec2(0.5), u_radius);
  vec2 uvShift = -normal * (rimCurve * u_refractStrength / max(u_resolution.x, u_resolution.y));
  vec2 baseUv = uv + uvShift;

  vec2 blurStep = vec2(u_blurPx) / max(u_resolution, vec2(1.0));
  vec3 refracted;

  if (u_dispersion > 0.0001 && rimCurve > 0.01) {
    vec2 dispVec = normal * (rimCurve * u_dispersion);
    float r = sampleBlur(baseUv + dispVec, blurStep).r;
    float g = sampleBlur(baseUv, blurStep).g;
    float b = sampleBlur(baseUv - dispVec, blurStep).b;
    refracted = vec3(r, g, b);
  } else {
    refracted = sampleBlur(baseUv, blurStep);
  }

  // Slight vibrancy boost on refracted backdrop so dark/light wallpaper stays luminous
  float luma = dot(refracted, vec3(0.299, 0.587, 0.114));
  refracted = mix(vec3(luma), refracted, u_isDark > 0.5 ? 1.18 : 1.08);

  // Scrim mix with theme shell tint (keeps text crisp at all opacities)
  vec3 glassColor = mix(refracted, u_tint, u_tintAlpha);

  // Edge Color Bleed: let refracted perimeter color softly tint the glass bevel
  float edgeGlow = 1.0 - smoothstep(0.0, 6.0, insetDist);
  glassColor = mix(glassColor, refracted * (u_isDark > 0.5 ? 1.25 : 1.05), edgeGlow * 0.18 * u_rimStrength);

  // 135-degree directional optical rim specular highlight (bright top-left, bounce bottom-right)
  vec2 lightDir = normalize(vec2(-0.72, -0.69));
  float specAlign = dot(normal, lightDir);
  float topLeftRim = pow(max(0.0, specAlign), 1.4);
  float bounceRim = pow(max(0.0, -specAlign), 2.2) * 0.42;
  float hairline = 1.0 - smoothstep(0.4, 2.0, insetDist);
  vec3 rimTint = mix(vec3(1.0), mix(refracted, u_accent, 0.35), 0.24);
  float rimAlpha = hairline * (0.14 + 0.86 * (topLeftRim + bounceRim)) * u_rimStrength;
  glassColor += rimTint * rimAlpha * (u_isDark > 0.5 ? 0.26 : 0.42);

  fragColor = vec4(glassColor, shapeMask);
}
`

function parseHexColor(hex: string, fallback: [number, number, number]): [number, number, number] {
  const clean = (hex || '').trim().replace('#', '')
  if (clean.length === 6 || clean.length === 8) {
    const r = parseInt(clean.slice(0, 2), 16)
    const g = parseInt(clean.slice(2, 4), 16)
    const b = parseInt(clean.slice(4, 6), 16)
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r / 255, g / 255, b / 255]
    }
  }
  return fallback
}

function compileShader(ctx: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const shader = ctx.createShader(type)
  if (!shader) return null
  ctx.shaderSource(shader, src)
  ctx.compileShader(shader)
  if (!ctx.getShaderParameter(shader, ctx.COMPILE_STATUS)) {
    ctx.deleteShader(shader)
    return null
  }
  return shader
}

function initWebGL(): boolean {
  const canvas = canvasRef.value
  if (!canvas) return false
  const ctx = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
    powerPreference: 'low-power',
  })
  if (!ctx) return false

  const vs = compileShader(ctx, ctx.VERTEX_SHADER, VERT_SRC)
  const fs = compileShader(ctx, ctx.FRAGMENT_SHADER, FRAG_SRC)
  if (!vs || !fs) return false

  const prog = ctx.createProgram()
  if (!prog) return false
  ctx.attachShader(prog, vs)
  ctx.attachShader(prog, fs)
  ctx.linkProgram(prog)
  ctx.deleteShader(vs)
  ctx.deleteShader(fs)

  if (!ctx.getProgramParameter(prog, ctx.LINK_STATUS)) {
    ctx.deleteProgram(prog)
    return false
  }

  const tex = ctx.createTexture()
  const arr = ctx.createVertexArray()
  if (!tex || !arr) {
    ctx.deleteProgram(prog)
    return false
  }

  ctx.bindTexture(ctx.TEXTURE_2D, tex)
  ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MIN_FILTER, ctx.LINEAR)
  ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MAG_FILTER, ctx.LINEAR)
  ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_S, ctx.CLAMP_TO_EDGE)
  ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_T, ctx.CLAMP_TO_EDGE)

  gl = ctx
  program = prog
  texture = tex
  vao = arr
  return true
}

function renderFrame() {
  if (!gl || !program || !texture || !vao || !hasTexture.value || !refractionActive.value) return
  const canvas = canvasRef.value
  if (!canvas) return

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const cssW = Math.max(1, canvas.clientWidth)
  const cssH = Math.max(1, canvas.clientHeight)
  const targetW = Math.round(cssW * dpr)
  const targetH = Math.round(cssH * dpr)
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW
    canvas.height = targetH
  }

  gl.viewport(0, 0, canvas.width, canvas.height)
  gl.clearColor(0, 0, 0, 0)
  gl.clear(gl.COLOR_BUFFER_BIT)
  gl.useProgram(program)
  gl.bindVertexArray(vao)
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, texture)

  const mode = props.glassMode
  const isDark = props.colorMode === 'dark'
  const clampedOpacity = Math.min(1, Math.max(0.2, props.opacity))
  const opProgress = (clampedOpacity - 0.2) / 0.8

  // Optical presets calibrated to Bubai LiquidMorph materials
  const blurPx = mode === 'bright' ? 2.8 : mode === 'frost' ? 7.8 : 13.0
  const refractStrength = mode === 'bright' ? 16.0 : mode === 'frost' ? 9.0 : 3.0
  const dispersion = mode === 'bright' ? 0.0028 : mode === 'frost' ? 0.001 : 0.0
  const rimStrength = mode === 'bright' ? 1.0 : mode === 'frost' ? 0.72 : 0.35

  // Keep real desktop bleed visible at lower/mid opacity; smoothly reach full solid at 100%
  const tintAlpha =
    mode === 'bright'
      ? 0.22 + 0.78 * Math.pow(opProgress, 1.18)
      : mode === 'frost'
        ? 0.36 + 0.64 * Math.pow(opProgress, 1.02)
        : 0.56 + 0.44 * Math.pow(opProgress, 0.88)

  const tintRgb = parseHexColor(props.tintHex, isDark ? [0.11, 0.095, 0.082] : [0.93, 0.905, 0.87])
  const accentRgb = parseHexColor(props.accentHex, [0.81, 0.56, 0.43])

  gl.uniform1i(gl.getUniformLocation(program, 'u_tex'), 0)
  gl.uniform2f(gl.getUniformLocation(program, 'u_resolution'), cssW, cssH)
  gl.uniform1f(gl.getUniformLocation(program, 'u_radius'), props.radius)
  gl.uniform1f(gl.getUniformLocation(program, 'u_blurPx'), blurPx)
  gl.uniform1f(gl.getUniformLocation(program, 'u_refractStrength'), refractStrength)
  gl.uniform1f(gl.getUniformLocation(program, 'u_dispersion'), dispersion)
  gl.uniform1f(gl.getUniformLocation(program, 'u_rimStrength'), rimStrength)
  gl.uniform1f(gl.getUniformLocation(program, 'u_tintAlpha'), tintAlpha)
  gl.uniform1f(gl.getUniformLocation(program, 'u_isDark'), isDark ? 1.0 : 0.0)
  gl.uniform3f(gl.getUniformLocation(program, 'u_tint'), tintRgb[0], tintRgb[1], tintRgb[2])
  gl.uniform3f(gl.getUniformLocation(program, 'u_accent'), accentRgb[0], accentRgb[1], accentRgb[2])

  gl.drawArrays(gl.TRIANGLES, 0, 3)
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i)
  }
  return out
}

async function refreshCapture(rect?: CaptureRect, opts?: CaptureOptions): Promise<CaptureStatus> {
  // An open-time snapshot targets the final panel bounds, even if an earlier
  // live capture is still finishing.
  while (rect && captureInFlight) {
    await captureInFlight
  }
  if (disposed || typeof window === 'undefined' || !props.refractionEnabled) return 'unsupported'
  if (!refractionActive.value) return 'unchanged'

  // The open event and live startup can share a frame without overlapping native captures.
  if (!captureInFlight) {
    captureInFlight = captureFrame(rect, opts).finally(() => {
      captureInFlight = null
    })
  }
  return captureInFlight
}

async function captureFrame(rect?: CaptureRect, opts?: CaptureOptions): Promise<CaptureStatus> {
  if (!gl && !initWebGL()) return 'unsupported'

  // Browser-only live preview hook: sample the preview stage's wallpaper canvas directly
  // so WebGL2 perimeter refraction, RGB dispersion, and blur run live outside Tauri too.
  if (!isTauri) {
    const previewProvider = (window as unknown as {
      __FLOWISLE_PREVIEW_BACKDROP__?: () => HTMLCanvasElement | null
    }).__FLOWISLE_PREVIEW_BACKDROP__
    const sourceCanvas = previewProvider?.()
    if (gl && texture && sourceCanvas && sourceCanvas.width > 0 && sourceCanvas.height > 0) {
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas)
      texWidth = sourceCanvas.width
      texHeight = sourceCanvas.height
      hasTexture.value = true
      renderFrame()
      return 'updated'
    }
    return 'unsupported'
  }

  try {
    if (releaseInFlight) await releaseInFlight
    if (disposed || !refractionActive.value) return 'unchanged'

    const res = await invoke<BackdropCaptureResult>('capture_panel_backdrop', {
      x: rect?.x ?? null,
      y: rect?.y ?? null,
      width: rect?.width ?? null,
      height: rect?.height ?? null,
      maxDim: opts?.maxDim ?? (opts?.force ? 260 : 210),
      force: opts?.force ?? false,
    })

    if (res.capture_excluded === false) liveCaptureSupported = false
    if (res.unchanged || disposed || !refractionActive.value) return 'unchanged'
    // Only the explicit open-time rectangle is sampled while the panel is offscreen.
    if (res.capture_excluded === false && !rect) return 'unsupported'
    if (!gl || !texture || res.width <= 0 || res.height <= 0) return 'error'
    const bytes = decodeBase64ToBytes(res.rgba_base64)
    if (bytes.byteLength !== res.width * res.height * 4) return 'error'

    gl.bindTexture(gl.TEXTURE_2D, texture)
    if (res.width !== texWidth || res.height !== texHeight) {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        res.width,
        res.height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        bytes,
      )
      texWidth = res.width
      texHeight = res.height
    } else {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, res.width, res.height, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
    }
    hasTexture.value = true
    renderFrame()
    return 'updated'
  } catch (error) {
    if (String(error) === 'backdrop capture is only supported on Windows') {
      liveCaptureSupported = false
      return 'unsupported'
    }
    return 'error'
  }
}

function canCaptureLive() {
  return !disposed && props.live && refractionActive.value && liveCaptureSupported && !document.hidden
}

function stopLiveCapture() {
  if (liveTimer !== null) {
    window.clearTimeout(liveTimer)
    liveTimer = null
  }
}

function scheduleLiveTick(delay: number) {
  liveTimer = window.setTimeout(() => {
    liveTimer = null
    if (canCaptureLive()) void runLiveTick()
  }, delay)
}

async function runLiveTick(force = false) {
  liveTickInFlight = true
  let result: CaptureStatus
  try {
    result = await refreshCapture(undefined, force ? { force: true, maxDim: 240 } : undefined)
  } catch {
    result = 'error'
  } finally {
    liveTickInFlight = false
  }
  if (!canCaptureLive() || result === 'unsupported') return

  if (result === 'updated') {
    idleStreak = 0
    scheduleLiveTick(45)
  } else if (result === 'unchanged') {
    idleStreak++
    scheduleLiveTick(idleStreak < 8 ? 55 : idleStreak < 20 ? 95 : 150)
  } else {
    scheduleLiveTick(500)
  }
}

function syncLiveCapture() {
  if (!canCaptureLive()) {
    stopLiveCapture()
  } else if (liveTimer === null && !liveTickInFlight) {
    idleStreak = 0
    void runLiveTick(true)
  }
}

function releaseCaptureExclusion() {
  if (releaseInFlight) return
  // Restore screenshot visibility after any capture that could still enable exclusion.
  releaseInFlight = Promise.resolve(captureInFlight)
    .catch(() => {})
    .then(() => invoke('set_panel_capture_excluded', { excluded: false }))
    .then(() => {}, () => {})
    .finally(() => {
      releaseInFlight = null
    })
}

watch(
  () => [props.live, props.refractionEnabled, props.opacity],
  () => {
    if (!props.refractionEnabled) hasTexture.value = false
    if (!isTauri) return
    syncLiveCapture()
    if (!refractionActive.value) releaseCaptureExclusion()
  },
)

watch(
  () => [
    props.glassMode,
    props.colorMode,
    props.opacity,
    props.radius,
    props.refractionEnabled,
    props.tintHex,
    props.accentHex,
  ],
  () => {
    renderFrame()
  },
)

watch(
  () => props.captureTrigger,
  (next) => {
    if (next > 0 && props.refractionEnabled) {
      void refreshCapture()
    }
  },
)

function onPreviewBackdropReady() {
  if (!isTauri && props.refractionEnabled) {
    void refreshCapture()
  }
}

onMounted(() => {
  initWebGL()
  if (isTauri) {
    document.addEventListener('visibilitychange', syncLiveCapture)
    syncLiveCapture()
    if (!refractionActive.value) releaseCaptureExclusion()
  } else {
    window.addEventListener('flowisle:preview-backdrop-ready', onPreviewBackdropReady)
    window.setTimeout(() => {
      if (props.refractionEnabled) void refreshCapture()
    }, 60)
  }
  if (canvasRef.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      renderFrame()
    })
    resizeObserver.observe(canvasRef.value)
  }
})

onUnmounted(() => {
  disposed = true
  stopLiveCapture()
  if (isTauri) {
    document.removeEventListener('visibilitychange', syncLiveCapture)
    releaseCaptureExclusion()
  } else {
    window.removeEventListener('flowisle:preview-backdrop-ready', onPreviewBackdropReady)
  }
  resizeObserver?.disconnect()
  resizeObserver = null
  if (gl) {
    if (texture) gl.deleteTexture(texture)
    if (vao) gl.deleteVertexArray(vao)
    if (program) gl.deleteProgram(program)
  }
  gl = null
  texture = null
  vao = null
  program = null
})

defineExpose({ refreshCapture })
</script>

<template>
  <canvas
    ref="canvasRef"
    class="panel-backdrop liquid-glass-backdrop"
    :class="{ 'is-active': hasTexture && refractionActive }"
    aria-hidden="true"
  />
</template>

<style scoped>
.liquid-glass-backdrop {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border-radius: inherit;
  pointer-events: none;
  z-index: 0;
  opacity: 0;
  transition: opacity 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.liquid-glass-backdrop.is-active {
  opacity: 1;
}
</style>
