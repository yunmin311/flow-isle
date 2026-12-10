<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import PanelApp from '../panel/PanelApp.vue'
import { useSettings, presetThemes, type PanelGlass, type MonoFontStyle } from '../composables/useSettings'
import { useDailyStats } from '../composables/useDailyStats'

type WallpaperId = 'macos-stripes' | 'win11-bloom' | 'midnight-aurora' | 'gallery-mist'

const { settings, settingsReady, resolvedColorMode } = useSettings()
const { dailyStats, getDateString } = useDailyStats()

const wallpaper = ref<WallpaperId>('macos-stripes')
const wallpaperCanvasRef = ref<HTMLCanvasElement | null>(null)
const panelCropCanvas = document.createElement('canvas')
panelCropCanvas.width = 210
panelCropCanvas.height = 300

const wallpapers: Array<{ id: WallpaperId; label: string }> = [
  { id: 'macos-stripes', label: 'macOS 彩带' },
  { id: 'win11-bloom', label: 'Win11 Bloom' },
  { id: 'midnight-aurora', label: '暗夜流光' },
  { id: 'gallery-mist', label: '画廊柔雾' },
]

const glassList: Array<{ id: PanelGlass; label: string }> = [
  { id: 'bright', label: '液态琉璃' },
  { id: 'frost', label: '微雾凝霜' },
  { id: 'acrylic', label: '静谧哑光' },
]

const monoList: Array<{ id: MonoFontStyle; label: string }> = [
  { id: 'jetbrains', label: '温润现代' },
  { id: 'departure', label: '像素点阵' },
]

function seedPreviewStats() {
  if (dailyStats.value.length > 0) return
  const today = new Date()
  const seeded = []
  for (let i = 65; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(today.getDate() - i)
    const wave = Math.sin(i * 0.42) * 0.5 + 0.5
    const spike = (i % 7 === 2 || i % 11 === 0) ? 1.4 : 1.0
    const rest = i > 0 && i % 9 === 4
    const pomos = i === 0 ? 3 : rest ? 0 : Math.max(0, Math.round((wave * 5 + (i % 3)) * spike))
    const mins = pomos * 25
    if (pomos > 0 || i === 0) {
      seeded.push({
        date: getDateString(d),
        pomodoros: pomos,
        focusMinutes: mins,
        tasksCompleted: Math.max(1, Math.floor(pomos * 0.7)),
        completedTitles: i === 0
          ? ['梳理液态玻璃视觉层级', '优化 24px 像素图标格网', '测试 2.5D 体素热力图']
          : ['核心任务专注推进', '整理工作流与笔记'],
      })
    }
  }
  dailyStats.value = seeded
}

function drawWallpaper(id: WallpaperId) {
  const canvas = wallpaperCanvasRef.value
  if (!canvas) return
  const w = Math.max(800, window.innerWidth)
  const h = Math.max(680, window.innerHeight)
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  ctx.clearRect(0, 0, w, h)

  if (id === 'macos-stripes') {
    // High-contrast vibrant Apple-style curved color ribbons (like the Crisp Pulse screenshots)
    const bg = ctx.createLinearGradient(0, 0, w, h)
    bg.addColorStop(0, '#2a3ef0')
    bg.addColorStop(0.5, '#6328df')
    bg.addColorStop(1, '#1a2468')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, w, h)

    const blobs: Array<[number, number, number, string]> = [
      [w * 0.22, h * 0.28, w * 0.28, '#ff5f6d'],
      [w * 0.78, h * 0.22, w * 0.30, '#00c6ff'],
      [w * 0.54, h * 0.78, w * 0.32, '#f9a825'],
      [w * 0.26, h * 0.72, w * 0.26, '#38ef7d'],
      [w * 0.68, h * 0.54, w * 0.26, '#ff7eb3'],
    ]
    for (const [cx, cy, r, color] of blobs) {
      const g = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r)
      g.addColorStop(0, color)
      g.addColorStop(0.55, color + 'aa')
      g.addColorStop(1, color + '00')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
      ctx.fill()
    }

    // Crisp white orbital arcs so edge refraction bending is immediately visible
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)'
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.arc(w * 0.36, h * 0.45, Math.min(w, h) * 0.36, 0, Math.PI * 2)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(255, 232, 168, 0.68)'
    ctx.lineWidth = 8
    ctx.beginPath()
    ctx.arc(w * 0.64, h * 0.56, Math.min(w, h) * 0.32, 0, Math.PI * 2)
    ctx.stroke()
  } else if (id === 'win11-bloom') {
    // Windows 11 Bloom style (matching Bubai LiquidClock preview)
    const bg = ctx.createLinearGradient(0, 0, w, h)
    bg.addColorStop(0, '#091a3e')
    bg.addColorStop(0.5, '#0f3068')
    bg.addColorStop(1, '#08142d')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, w, h)

    const petals: Array<[number, number, number, number, string]> = [
      [w * 0.48, h * 0.48, 280, 150, '#2b8cff'],
      [w * 0.55, h * 0.42, 240, 130, '#58c4ff'],
      [w * 0.42, h * 0.54, 260, 140, '#1e50d8'],
      [w * 0.52, h * 0.58, 210, 110, '#72d8ff'],
    ]
    petals.forEach(([x, y, rx, ry, color], idx) => {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(-0.45 + idx * 0.32)
      const g = ctx.createRadialGradient(-rx * 0.2, -ry * 0.2, 10, 0, 0, rx)
      g.addColorStop(0, '#c8f1ff')
      g.addColorStop(0.35, color)
      g.addColorStop(1, 'rgba(12, 36, 94, 0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    })
  } else if (id === 'midnight-aurora') {
    const bg = ctx.createLinearGradient(0, 0, w, h)
    bg.addColorStop(0, '#0d101b')
    bg.addColorStop(0.5, '#171328')
    bg.addColorStop(1, '#0d1924')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, w, h)

    const auroras: Array<[number, number, number, string]> = [
      [w * 0.32, h * 0.36, w * 0.32, '#d97757'],
      [w * 0.66, h * 0.44, w * 0.30, '#5b8def'],
      [w * 0.48, h * 0.70, w * 0.28, '#53b897'],
    ]
    for (const [cx, cy, r, color] of auroras) {
      const g = ctx.createRadialGradient(cx, cy, 12, cx, cy, r)
      g.addColorStop(0, color + 'cc')
      g.addColorStop(1, color + '00')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
      ctx.fill()
    }
  } else {
    // Minimal gallery light mist
    const bg = ctx.createLinearGradient(0, 0, w, h)
    bg.addColorStop(0, '#ece8e1')
    bg.addColorStop(0.5, '#e2e7ee')
    bg.addColorStop(1, '#ebe4db')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, w, h)

    const g1 = ctx.createRadialGradient(w * 0.35, h * 0.35, 20, w * 0.35, h * 0.35, w * 0.35)
    g1.addColorStop(0, 'rgba(218, 162, 122, 0.45)')
    g1.addColorStop(1, 'rgba(218, 162, 122, 0)')
    ctx.fillStyle = g1
    ctx.fillRect(0, 0, w, h)

    const g2 = ctx.createRadialGradient(w * 0.65, h * 0.62, 20, w * 0.65, h * 0.62, w * 0.34)
    g2.addColorStop(0, 'rgba(118, 162, 198, 0.42)')
    g2.addColorStop(1, 'rgba(118, 162, 198, 0)')
    ctx.fillStyle = g2
    ctx.fillRect(0, 0, w, h)
  }

  updateBackdropCrop()
}

function updateBackdropCrop() {
  const src = wallpaperCanvasRef.value
  const host = document.querySelector<HTMLElement>('.preview-panel-frame')
  if (!src || !host) return
  const r = host.getBoundingClientRect()
  const ctx = panelCropCanvas.getContext('2d')
  if (!ctx || r.width <= 0 || r.height <= 0) return
  ctx.clearRect(0, 0, panelCropCanvas.width, panelCropCanvas.height)
  ctx.drawImage(
    src,
    r.left,
    r.top,
    r.width,
    r.height,
    0,
    0,
    panelCropCanvas.width,
    panelCropCanvas.height,
  )
  window.dispatchEvent(new CustomEvent('flowisle:preview-backdrop-ready'))
}

function onResize() {
  drawWallpaper(wallpaper.value)
}

watch(wallpaper, (next) => {
  drawWallpaper(next)
})

let defaultsApplied = false
function applyPreviewDefaults() {
  if (defaultsApplied) return
  defaultsApplied = true
  settings.value.onboardingCompleted = true
  settings.value.panelOpacity = 0.62
  settings.value.panelGlass = 'bright'
  settings.value.colorMode = 'dark'
  settings.value.glassRefraction = true
}

watch(
  settingsReady,
  (ready) => {
    if (ready) applyPreviewDefaults()
  },
  { immediate: true },
)

onMounted(() => {
  // Seed demo stats AFTER useDailyStats's async load() finishes its browser fallback
  window.setTimeout(() => {
    seedPreviewStats()
  }, 120)

  ;(window as unknown as { __FLOWISLE_PREVIEW_BACKDROP__?: () => HTMLCanvasElement }).__FLOWISLE_PREVIEW_BACKDROP__ =
    () => panelCropCanvas

  drawWallpaper(wallpaper.value)
  window.addEventListener('resize', onResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', onResize)
})
</script>

<template>
  <div class="preview-stage">
    <canvas ref="wallpaperCanvasRef" class="stage-wallpaper" aria-hidden="true" />

    <div class="stage-layout">
      <!-- Real FlowIsle 420x600 Panel (100% real Vue components + WebGL2 Liquid Glass shader) -->
      <div class="preview-panel-frame">
        <PanelApp />
      </div>

      <!-- Minimal Preview Controls Sidebar (outside the app panel) -->
      <aside class="stage-controls" aria-label="实时预览调节器">
        <div class="ctrl-header">
          <span class="ctrl-badge">LIVE PREVIEW</span>
          <h2>FlowIsle 视觉重构实机预览</h2>
          <p>左侧为 100% 真实 Vue 面板与 WebGL2 光学玻璃着色器，可点进「足迹 → 2.5D 体素」与「设置」体验全套新特性。</p>
        </div>

        <div class="ctrl-group">
          <label>桌面壁纸（验证边缘折射与透光）</label>
          <div class="ctrl-pills">
            <button
              v-for="w in wallpapers"
              :key="w.id"
              type="button"
              :class="{ active: wallpaper === w.id }"
              @click="wallpaper = w.id"
            >
              {{ w.label }}
            </button>
          </div>
        </div>

        <div class="ctrl-group">
          <label>外观模式</label>
          <div class="ctrl-pills">
            <button type="button" :class="{ active: resolvedColorMode === 'dark' }" @click="settings.colorMode = 'dark'">深色</button>
            <button type="button" :class="{ active: resolvedColorMode === 'light' }" @click="settings.colorMode = 'light'">浅色</button>
          </div>
        </div>

        <div class="ctrl-group">
          <label>玻璃材质预设</label>
          <div class="ctrl-pills">
            <button
              v-for="g in glassList"
              :key="g.id"
              type="button"
              :class="{ active: settings.panelGlass === g.id }"
              @click="settings.panelGlass = g.id"
            >
              {{ g.label }}
            </button>
          </div>
        </div>

        <div class="ctrl-group">
          <label class="ctrl-row">
            <span>面板不透明度</span>
            <span class="mono-num">{{ Math.round(settings.panelOpacity * 100) }}%</span>
          </label>
          <input
            v-model.number="settings.panelOpacity"
            type="range"
            min="0.25"
            max="1"
            step="0.01"
            class="ctrl-slider"
          />
        </div>

        <div class="ctrl-group">
          <label class="ctrl-row">
            <span>WebGL2 边缘折射与色散</span>
            <input v-model="settings.glassRefraction" type="checkbox" />
          </label>
        </div>

        <div class="ctrl-group">
          <label>数字与计时器字体</label>
          <div class="ctrl-pills">
            <button
              v-for="m in monoList"
              :key="m.id"
              type="button"
              :class="{ active: (settings.monoFont ?? 'jetbrains') === m.id }"
              @click="settings.monoFont = m.id"
            >
              {{ m.label }}
            </button>
          </div>
        </div>

        <div class="ctrl-group">
          <label>6 套矿石主题</label>
          <div class="ctrl-swatches">
            <button
              v-for="t in presetThemes"
              :key="t.id"
              type="button"
              class="swatch-btn"
              :class="{ active: settings.activeThemeId === t.id }"
              :title="t.name"
              @click="settings.activeThemeId = t.id"
            >
              <span class="swatch-dot" :style="{ background: resolvedColorMode === 'dark' ? t.darkFocusColor : t.focusColor }" />
              <span>{{ t.name }}</span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.preview-stage {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.stage-wallpaper {
  position: fixed;
  inset: 0;
  width: 100vw;
  height: 100vh;
  z-index: 0;
  pointer-events: none;
}

.stage-layout {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 28px;
  flex-wrap: wrap;
  justify-content: center;
}

.preview-panel-frame {
  width: 420px;
  height: 600px;
  border-radius: 22px;
  box-shadow: 0 26px 70px rgba(0, 0, 0, 0.36);
  flex-shrink: 0;
  position: relative;
}

.preview-panel-frame :deep(.panel-root) {
  width: 420px !important;
  height: 600px !important;
}

.stage-controls {
  width: 310px;
  padding: 18px;
  border-radius: 18px;
  background: rgba(18, 20, 26, 0.78);
  border: 1px solid rgba(240, 242, 248, 0.14);
  box-shadow: inset 0 1px 0 rgba(240, 242, 248, 0.14), 0 18px 42px rgba(0, 0, 0, 0.32);
  color: #f1f2f5;
  display: flex;
  flex-direction: column;
  gap: 14px;
  font-family: var(--font-ui);
}

.ctrl-header h2 {
  margin: 6px 0 4px;
  font-size: 15px;
  font-weight: 650;
  letter-spacing: -0.01em;
}

.ctrl-header p {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.5;
  color: rgba(241, 242, 245, 0.72);
}

.ctrl-badge {
  display: inline-block;
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  padding: 2px 7px;
  border-radius: 5px;
  background: rgba(207, 142, 109, 0.22);
  color: #f0b899;
}

.ctrl-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ctrl-group label {
  font-size: 11px;
  color: rgba(241, 242, 245, 0.68);
  font-weight: 500;
}

.ctrl-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.ctrl-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.ctrl-pills button,
.swatch-btn {
  padding: 5px 9px;
  border-radius: 8px;
  border: 1px solid rgba(240, 242, 248, 0.12);
  background: rgba(240, 242, 248, 0.06);
  color: rgba(241, 242, 245, 0.84);
  font-size: 11.5px;
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease;
}

.ctrl-pills button:hover,
.swatch-btn:hover {
  background: rgba(255, 255, 255, 0.12);
}

.ctrl-pills button.active,
.swatch-btn.active {
  background: rgba(207, 142, 109, 0.28);
  border-color: rgba(207, 142, 109, 0.72);
  color: #f8f9fb;
}

.ctrl-slider {
  width: 100%;
  accent-color: #cf8e6d;
}

.ctrl-swatches {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px;
}

.swatch-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  justify-content: flex-start;
}

.swatch-dot {
  width: 9px;
  height: 9px;
  border-radius: 3px;
  flex-shrink: 0;
}
</style>
