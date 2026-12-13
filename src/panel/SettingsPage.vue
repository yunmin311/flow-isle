<script setup lang="ts">
import { computed, ref, watch, nextTick, onMounted, onUnmounted, onActivated, onDeactivated } from 'vue'
import PixelSlider from '../components/PixelSlider.vue'
import { invoke } from '@tauri-apps/api/core'
import { getVersion } from '@tauri-apps/api/app'
import {
  useSettings,
  updateSettingsLive,
  commitSettings,
  presetThemes,
  PANEL_SIZE_PRESETS,
  PANEL_WIDTH_MIN,
  PANEL_WIDTH_MAX,
  PANEL_HEIGHT_MIN,
  PANEL_HEIGHT_MAX,
  type ColorMode,
  type IslandDisplayMode,
  type PanelGlass,
  type Settings,
  type UnreadBadgeMode,
} from '../composables/useSettings'
import { useNotifications } from '../composables/useNotifications'
import { useForkUpdate } from '../composables/useForkUpdate'
import AboutDialog from './AboutDialog.vue'
import BackButton from './BackButton.vue'
import EmailAccounts from './EmailAccounts.vue'
import HintTip from './HintTip.vue'
import StatNumber from '../components/StatNumber.vue'
import { triggerPixelBurstFromEvent } from '../utils/pixelSpark'
const settingsTab = ref('notifications')
const emailEditing = ref(false)
const settingsRoot = ref<HTMLElement | null>(null)
const settingsTabs = [{ id: 'notifications', label: '通知' }, { id: 'appearance', label: '外观' }, { id: 'focus', label: '专注' }, { id: 'general', label: '通用' }]
const settingsTabIndex = computed(() => Math.max(0, settingsTabs.findIndex(t => t.id === settingsTab.value)))

watch([settingsTab, emailEditing], () => { void nextTick(() => settingsRoot.value?.scrollTo(0, 0)) })
watch(settingsTab, (next, prev) => {
  emailEditing.value = false
  if (next === prev) return
  if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const nextIdx = settingsTabs.findIndex(t => t.id === next)
  const prevIdx = settingsTabs.findIndex(t => t.id === prev)
  const dir = nextIdx >= prevIdx ? 1 : -1
  void nextTick(() => {
    const sections = settingsRoot.value?.querySelectorAll<HTMLElement>('.settings-section')
    if (!sections) return
    sections.forEach((sec) => {
      if (sec.offsetParent === null || typeof sec.animate !== 'function') return
      sec.animate(
        [
          { opacity: 0.35, transform: `translate3d(${dir * 14}px, 0, 0)` },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 155, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      )
    })
  })
})

const emit = defineEmits<{ back: []; openOnboarding: [] }>()

const { settings, resolvedColorMode, resetSettings } = useSettings()
const isDarkPreview = computed(() => resolvedColorMode.value === 'dark')
const { records } = useNotifications()

// 系统通知镜像：来源屏蔽（最近来源 + 已屏蔽来源合并展示，确保可撤销）
const mirrorSources = computed(() => {
  const keys: string[] = []
  const push = (value: string) => {
    const key = value.trim()
    if (key && !keys.includes(key)) keys.push(key)
  }
  for (const key of settings.value.systemNotificationKnownSources ?? []) push(key)
  for (const record of records.value) {
    if (record.kind === 'system') push(record.app || record.aumid || '')
  }
  for (const key of settings.value.systemNotificationMutedApps ?? []) push(key)
  for (const key of settings.value.systemNotificationAllowedApps ?? []) push(key)
  return keys.slice(0, 60)
})

const sourcesExpanded = ref(false)
const sourcesProbing = ref(false)
const sourcesStatus = ref('')

const sourceSummary = computed(() => {
  const total = mirrorSources.value.length
  if (total === 0) return '暂无来源'
  if ((settings.value.systemNotificationMirrorMode ?? 'all') === 'selected') {
    const allowed = (settings.value.systemNotificationAllowedApps ?? []).length
    return `${total} 个来源 · ${allowed} 个已允许`
  }
  const muted = (settings.value.systemNotificationMutedApps ?? []).length
  return `${total} 个来源 · ${muted} 个已屏蔽`
})

async function probeNotificationSources() {
  sourcesProbing.value = true
  sourcesStatus.value = '正在检测...'
  try {
    const sources = await invoke<Array<{ app: string; aumid: string }>>('probe_notification_sources')
    const names = sources.map(source => (source.app || source.aumid || '').trim()).filter(Boolean)
    const existing = settings.value.systemNotificationKnownSources ?? []
    const added = names.filter(
      name => !existing.some(entry => entry.toLowerCase() === name.toLowerCase()),
    )
    const merged = [...existing]
    for (const name of names) {
      if (!merged.some(entry => entry.toLowerCase() === name.toLowerCase())) {
        merged.push(name)
      }
    }
    settings.value.systemNotificationKnownSources = merged.slice(-80)
    sourcesStatus.value = names.length
      ? `检测到 ${names.length} 个来源${added.length ? `，新增 ${added.length} 个` : ''}`
      : '当前通知中心没有可检测的来源'
  } catch (e) {
    sourcesStatus.value = typeof e === 'string' ? e : '检测来源失败'
  } finally {
    sourcesProbing.value = false
  }
}

const focusAssistStatus = ref('')
const windowsDndMode = ref<'off' | 'priority' | 'alarms' | 'toasts-off' | 'unknown'>('unknown')
const dndRefreshing = ref(false)

const dndStatusLabel = computed(() => {
  if (windowsDndMode.value === 'priority' || windowsDndMode.value === 'alarms') return '已开启请勿打扰'
  if (windowsDndMode.value === 'toasts-off') return '系统通知总开关已关'
  if (windowsDndMode.value === 'off') return '未开启'
  return '未知'
})

const dndGuideText = computed(() => {
  if (windowsDndMode.value === 'priority' || windowsDndMode.value === 'alarms') {
    return '最佳状态：Windows 右下角原生横幅已隐藏，应用通知仍正常进入通知中心并由 FlowIsle 灵动岛接管。'
  }
  if (windowsDndMode.value === 'toasts-off') {
    return '检测到 Windows「通知」总开关已关闭，系统会停止向 FlowIsle 下发应用通知。请在系统设置中先打开最顶部的「通知」，再打开下方的「请勿打扰」。'
  }
  return '受 Windows 11 系统权限限制，应用无法直接改写「请勿打扰」。请在系统设置中保持顶部「通知」开启、并打开「请勿打扰」（或按 Win+N 点右上角铃铛/月亮图标），即可屏蔽右下角弹窗并由灵动岛接管。'
})

async function refreshWindowsDndMode(manual = false) {
  if (manual) dndRefreshing.value = true
  try {
    const mode = await invoke<string>('get_windows_dnd_mode')
    if (mode === 'off' || mode === 'priority' || mode === 'alarms' || mode === 'toasts-off') {
      windowsDndMode.value = mode
    } else {
      windowsDndMode.value = 'unknown'
    }
    if (manual) {
      focusAssistStatus.value = `状态已更新：${dndStatusLabel.value}`
    }
  } catch {
    windowsDndMode.value = 'unknown'
  } finally {
    if (manual) dndRefreshing.value = false
  }
}

async function openFocusAssistSettings() {
  focusAssistStatus.value = ''
  try {
    await invoke('open_focus_assist_settings')
    focusAssistStatus.value = '已打开 Windows 通知设置，切换后此页会自动同步状态'
  } catch (e) {
    focusAssistStatus.value = typeof e === 'string' ? e : '无法打开 Windows 通知设置'
  }
}

let focusListenerBound = false
let pageActive = false
let dndPollTimer: ReturnType<typeof setInterval> | null = null

function onWindowFocusRefreshDnd() {
  void refreshWindowsDndMode(false)
}

function syncDndLivePolling() {
  const shouldPoll = pageActive && settingsTab.value === 'notifications'
  if (shouldPoll) {
    if (dndPollTimer === null) {
      dndPollTimer = setInterval(() => {
        void refreshWindowsDndMode(false)
      }, 2000)
    }
  } else if (dndPollTimer !== null) {
    clearInterval(dndPollTimer)
    dndPollTimer = null
  }
}

watch(settingsTab, (tab) => {
  if (tab === 'notifications') void refreshWindowsDndMode(false)
  syncDndLivePolling()
})

function bindFocusListener() {
  pageActive = true
  if (!focusListenerBound) {
    window.addEventListener('focus', onWindowFocusRefreshDnd)
    focusListenerBound = true
  }
  syncDndLivePolling()
}
function unbindFocusListener() {
  pageActive = false
  if (focusListenerBound) {
    window.removeEventListener('focus', onWindowFocusRefreshDnd)
    focusListenerBound = false
  }
  syncDndLivePolling()
}

onMounted(() => {
  void refreshWindowsDndMode(false)
  bindFocusListener()
})
onActivated(() => {
  void refreshWindowsDndMode(false)
  bindFocusListener()
})
onDeactivated(() => { unbindFocusListener() })
onUnmounted(() => { unbindFocusListener() })

function isSourceMuted(source: string): boolean {
  const list = settings.value.systemNotificationMutedApps ?? []
  return list.some(key => key.toLowerCase() === source.toLowerCase())
}

function isSourceAllowed(source: string): boolean {
  const list = settings.value.systemNotificationAllowedApps ?? []
  return list.some(key => key.toLowerCase() === source.toLowerCase())
}

function toggleSourceMute(source: string) {
  const list = settings.value.systemNotificationMutedApps ?? []
  settings.value.systemNotificationMutedApps = isSourceMuted(source)
    ? list.filter(key => key.toLowerCase() !== source.toLowerCase())
    : [...list, source]
}

function toggleSourceAllowed(source: string) {
  const list = settings.value.systemNotificationAllowedApps ?? []
  settings.value.systemNotificationAllowedApps = isSourceAllowed(source)
    ? list.filter(key => key.toLowerCase() !== source.toLowerCase())
    : [...list, source]
}

function toggleSource(source: string) {
  if ((settings.value.systemNotificationMirrorMode ?? 'all') === 'selected') {
    toggleSourceAllowed(source)
  } else {
    toggleSourceMute(source)
  }
}

const resetFeedback = ref(false)
let resetFeedbackTimer: ReturnType<typeof setTimeout> | undefined

function resetAllSettings() {
  if (!window.confirm('恢复所有设置为默认？主题、透明度、显示模式、快捷键和标语都会重置。')) return
  resetSettings()
  syncMottoDraft()
  syncPanelWindowSize(true)
  clearTimeout(resetFeedbackTimer)
  resetFeedback.value = true
  resetFeedbackTimer = setTimeout(() => {
    resetFeedback.value = false
  }, 2800)
}

// FlowIsle 机内自动更新：检查 Release、预览更新日志并一键下载热替换重启
const {
  checking: forkChecking,
  available: forkUpdateAvailable,
  installing: forkInstalling,
  canInAppInstall,
  releaseNotes: forkReleaseNotes,
  downloadProgress: forkDownloadProgress,
  statusText: forkUpdateStatus,
  check: checkForkUpdate,
  install: installForkUpdate,
  openLatest: openLatestRelease,
} = useForkUpdate()

// 标语编辑：输入时保留原始换行，失焦时再整理成有效行。
// 不能直接绑定 split/filter 的 computed，否则单独按 Enter 产生的空行会被立即过滤。
const mottoDraft = ref('')
const mottoEditing = ref(false)

function syncMottoDraft() {
  mottoDraft.value = (settings.value.idleMottos ?? []).join('\n')
}

function commitMottoDraft(normalize = false) {
  settings.value.idleMottos = mottoDraft.value
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
  if (normalize) {
    mottoDraft.value = (settings.value.idleMottos ?? []).join('\n')
  }
}

watch(
  () => settings.value.idleMottos,
  () => {
    if (!mottoEditing.value) syncMottoDraft()
  },
  { deep: true },
)


const showAbout = ref(false)
const isRecording = ref(false)
const appVersion = ref(__APP_VERSION__)

// 滑杆拖动期间仅预览内存态，松手/失焦/离开设置页时统一落盘，绝不阻塞显示方式等非滑杆开关
type LiveSliderKey = 'islandOpacity' | 'panelOpacity' | 'islandScale' | 'panelWidth' | 'panelHeight'

const sliderPatches: Record<LiveSliderKey, (value: number) => Partial<Settings>> = {
  islandOpacity: value => ({ islandOpacity: value }),
  panelOpacity: value => ({ panelOpacity: value }),
  islandScale: value => ({ islandScale: value }),
  panelWidth: value => ({ panelWidth: value }),
  panelHeight: value => ({ panelHeight: value }),
}

function onSliderInput(key: LiveSliderKey, value: number) {
  updateSettingsLive(sliderPatches[key](value))
}

function stepDailyTarget(delta: number) {
  const current = settings.value.dailyPomodoroTarget
  const base = Number.isFinite(current) ? current : 8
  settings.value.dailyPomodoroTarget = Math.min(24, Math.max(1, Math.round(base) + delta))
}

function onWindowReleaseCommit() {
  commitSettings()
}

const colorModeOptions: Array<{ id: ColorMode; label: string }> = [
  { id: 'dark', label: '深色' },
  { id: 'light', label: '浅色' },
  { id: 'system', label: '跟随系统' },
]

const displayModeOptions: Array<{ id: IslandDisplayMode; label: string; hint: string }> = [
  { id: 'resident', label: '常驻', hint: '胶囊始终显示在屏幕顶部' },
  { id: 'dock', label: '边缘停靠', hint: '贴边收起为专注条，鼠标悬停时展开' },
  { id: 'hidden', label: '完全隐藏', hint: '隐藏灵动岛与刘海，仅通过快捷键或托盘打开面板' },
]

const glassOptions: Array<{ id: PanelGlass; label: string; hint: string }> = [
  { id: 'frost', label: '微雾凝霜', hint: '温润丝绒雾面 + 方向光照肌理与柔焦边缘，默认最耐看' },
  { id: 'bright', label: '液态琉璃', hint: '高透光光学琉璃 + 方向强边光与边缘折射色散，融入桌面壁纸' },
  { id: 'acrylic', label: '静谧哑光', hint: '高不透明素瓷/矿石质感，零眩光，密集文字桌面最稳' },
]

const unreadBadgeOptions: Array<{ id: UnreadBadgeMode; label: string; hint: string }> = [
  { id: 'off', label: '关闭', hint: '灵动岛与底栏不显示未读红点或数字，彻底告别催促焦虑' },
  { id: 'dot', label: '微点', hint: '仅显示安静的柔和微点，不展示未读数字' },
  { id: 'count', label: '数字', hint: '显示未读数量角标' },
]

const activeUnreadBadgeHint = computed(
  () => unreadBadgeOptions.find(opt => opt.id === (settings.value.unreadBadgeMode ?? 'off'))?.hint ?? '',
)

const activePanelPresetIndex = computed(() =>
  PANEL_SIZE_PRESETS.findIndex(
    p => p.width === settings.value.panelWidth && p.height === settings.value.panelHeight,
  ),
)

let panelResizeRaf: number | null = null
function syncPanelWindowSize(immediate = false) {
  const send = () => {
    panelResizeRaf = null
    void invoke('set_panel_size', {
      width: settings.value.panelWidth,
      height: settings.value.panelHeight,
    }).catch(() => {})
  }
  if (immediate) {
    if (panelResizeRaf !== null) {
      window.cancelAnimationFrame(panelResizeRaf)
      panelResizeRaf = null
    }
    send()
    return
  }
  if (panelResizeRaf === null) {
    panelResizeRaf = window.requestAnimationFrame(send)
  }
}

function applyPanelPreset(width: number, height: number) {
  settings.value.panelWidth = width
  settings.value.panelHeight = height
  syncPanelWindowSize(true)
}

const activeGlassHint = computed(
  () => glassOptions.find(opt => opt.id === settings.value.panelGlass)?.hint ?? '',
)

function formatShortcut(key: string): string {
  if (!key) return '无'
  return key.replace('CommandOrControl', navigator.userAgent.includes('Mac') ? '⌘' : 'Ctrl')
    .replace('Alt', 'Alt')
    .replace('Shift', '⇧')
    .replace('Control', 'Ctrl')
}

function startRecording() {
  isRecording.value = true
}

function stopRecording() {
  isRecording.value = false
}

let recordedKey = ''

function buildCombo(e: KeyboardEvent): string {
  const mods: string[] = []
  if (e.ctrlKey) mods.push('Control')
  if (e.altKey) mods.push('Alt')
  if (e.metaKey) mods.push('CommandOrControl')
  if (e.shiftKey) mods.push('Shift')

  const code = e.code
  let keyName: string
  if (code.startsWith('Key')) keyName = code.slice(3)
  else if (code.startsWith('Digit')) keyName = code.slice(5)
  else keyName = code

  return mods.join('+') + '+' + keyName
}

function onRecordKeydown(e: KeyboardEvent) {
  if (!isRecording.value) return
  // Skip modifier-only presses
  if (e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta' || e.key === 'Shift') return
  // Skip if no modifier is held
  if (!e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) return

  e.preventDefault()
  e.stopPropagation()
  recordedKey = buildCombo(e)
}

function onRecordKeyup(e: KeyboardEvent) {
  if (!isRecording.value) return

  // Fallback: if keydown was intercepted (e.g. Option+Space on macOS),
  // capture the combo from keyup instead
  if (!recordedKey && (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey)) {
    if (e.key !== 'Control' && e.key !== 'Alt' && e.key !== 'Meta' && e.key !== 'Shift') {
      recordedKey = buildCombo(e)
    }
  }

  // Finalize when all modifiers are released
  if (!e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
    if (recordedKey) {
      settings.value.shortcutKey = recordedKey
      recordedKey = ''
      isRecording.value = false
    } else {
      // Released all mods without hitting a key — cancel
      isRecording.value = false
    }
  }
}

function resetRecording() {
  stopRecording()
  recordedKey = ''
}

function goBack() {
  showAbout.value = false
  resetRecording()
  nextTick()
  emit('back')
}

function switchColorMode(mode: ColorMode) {
  if (settings.value.colorMode === mode) return
  settings.value.colorMode = mode
}

let recordListenersBound = false

function bindRecordListeners() {
  if (recordListenersBound) return
  document.addEventListener('keydown', onRecordKeydown, true)
  document.addEventListener('keyup', onRecordKeyup, true)
  recordListenersBound = true
}

function unbindRecordListeners() {
  if (!recordListenersBound) return
  document.removeEventListener('keydown', onRecordKeydown, true)
  document.removeEventListener('keyup', onRecordKeyup, true)
  recordListenersBound = false
}

onMounted(() => {
  bindRecordListeners()
  window.addEventListener('pointerup', onWindowReleaseCommit, true)
  window.addEventListener('pointercancel', onWindowReleaseCommit, true)
  window.addEventListener('blur', onWindowReleaseCommit)
  syncMottoDraft()
  void getVersion()
    .then(version => { if (version) appVersion.value = version })
    .catch(() => {})
  if (settings.value.autoCheckUpdates) {
    void checkForkUpdate(false)
  }
})

onActivated(() => {
  bindRecordListeners()
  syncMottoDraft()
})

onDeactivated(() => {
  commitSettings()
  resetRecording()
  unbindRecordListeners()
})

onUnmounted(() => {
  commitSettings()
  clearTimeout(resetFeedbackTimer)
  window.removeEventListener('pointerup', onWindowReleaseCommit, true)
  window.removeEventListener('pointercancel', onWindowReleaseCommit, true)
  window.removeEventListener('blur', onWindowReleaseCommit)
  unbindRecordListeners()
})
</script>

<template>
  <div ref="settingsRoot" class="settings-page" :class="{ 'blurred': showAbout }">
    <div class="settings-header">
      <BackButton @click="goBack" />
      <button type="button" class="about-btn" title="关于 FlowIsle 与更新日志" @click="showAbout = true">
        <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="10" cy="10" r="7" fill="currentColor" fill-opacity="0.12" />
          <path d="M10 9.25v4.25" />
          <circle cx="10" cy="6.5" r="0.85" fill="currentColor" stroke="none" />
        </svg>
        <span>v{{ appVersion }} · 关于</span>
      </button>
    </div>

    <nav class="settings-tabs" aria-label="设置分类" :style="{ '--seg-index': settingsTabIndex }">
      <span class="settings-tab-thumb" aria-hidden="true" />
      <button v-for="tab in settingsTabs" :key="tab.id" :aria-pressed="settingsTab === tab.id" @click="settingsTab = tab.id">{{ tab.label }}</button>
    </nav>
    <div v-show="settingsTab === 'appearance'" class="settings-section">
      <div class="section-title">显示模式</div>
      <div
        class="mode-toggle"
        role="group"
        aria-label="主题模式"
        :style="{ '--seg-count': colorModeOptions.length, '--seg-index': Math.max(0, colorModeOptions.findIndex(o => o.id === settings.colorMode)) }"
      >
        <span class="seg-pixel-thumb" aria-hidden="true" />
        <button
          v-for="option in colorModeOptions"
          :key="option.id"
          type="button"
          class="mode-btn"
          :class="{ active: settings.colorMode === option.id }"
          @click="switchColorMode(option.id)"
        >
          {{ option.label }}
        </button>
      </div>

      <div class="section-subtitle">显示方式</div>
      <div
        class="mode-toggle"
        role="group"
        aria-label="灵动岛显示方式"
        :style="{ '--seg-count': displayModeOptions.length, '--seg-index': Math.max(0, displayModeOptions.findIndex(o => o.id === settings.islandDisplayMode)) }"
      >
        <span class="seg-pixel-thumb" aria-hidden="true" />
        <button
          v-for="opt in displayModeOptions"
          :key="opt.id"
          type="button"
          class="mode-btn"
          :class="{ active: settings.islandDisplayMode === opt.id }"
          @click="settings.islandDisplayMode = opt.id"
          :title="opt.hint"
        >
          {{ opt.label }}
        </button>
      </div>

      <div class="section-subtitle">玻璃质感<HintTip :text="activeGlassHint" /></div>
      <div
        class="mode-toggle material-toggle"
        role="group"
        aria-label="面板玻璃质感"
        :style="{ '--seg-count': glassOptions.length, '--seg-index': Math.max(0, glassOptions.findIndex(o => o.id === settings.panelGlass)) }"
      >
        <span class="seg-pixel-thumb" aria-hidden="true" />
        <button
          v-for="opt in glassOptions"
          :key="opt.id"
          type="button"
          class="mode-btn"
          :class="{ active: settings.panelGlass === opt.id }"
          :aria-pressed="settings.panelGlass === opt.id"
          @click="settings.panelGlass = opt.id"
          :title="opt.hint"
        >
          <svg class="material-icon" width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <g v-if="opt.id === 'frost'">
              <rect x="1.5" y="2.5" width="11" height="9" rx="1.5" fill="currentColor" fill-opacity=".14" stroke="currentColor" />
              <circle cx="4.5" cy="6" r=".7" fill="currentColor" />
              <circle cx="7" cy="8.5" r=".7" fill="currentColor" />
              <circle cx="9.5" cy="6" r=".7" fill="currentColor" />
            </g>
            <g v-else-if="opt.id === 'bright'" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">
              <path d="M4 2.5h8l-2 9H2z" fill="currentColor" fill-opacity=".1" />
              <path d="m4 9 5-5" />
              <path d="m6.5 9.5 2-2" opacity=".55" />
            </g>
            <g v-else>
              <rect x="1.5" y="2.5" width="11" height="9" rx="1.5" fill="currentColor" fill-opacity=".65" stroke="currentColor" />
              <path d="M3.5 9.5h7" stroke="currentColor" />
            </g>
          </svg>
          <span>{{ opt.label }}</span>
        </button>
      </div>

      <div class="update-toggle-row" style="margin-top: 10px;">
        <div class="update-copy">
          <span class="update-label"><HintTip label="桌面实时光学折射（Windows）" text="实时采样背后桌面并由 WebGL2 着色器渲染动态圆角折射、高斯柔焦与轻微色散，背后页面滚动或播放视频时同步流动；静止时自动降频几乎零开销（注：开启期间系统会隐藏本面板于外部截屏之外，如需截取面板本身可临时关闭）" /></span>
        </div>
        <label class="switch" aria-label="桌面实时光学折射（Windows）">
          <input v-model="settings.glassRefraction" type="checkbox" />
          <span class="switch-track"></span>
        </label>
      </div>
    </div>

    <!-- 更新 -->
    <div v-show="settingsTab === 'general'" class="settings-section">
      <div class="section-title">交互</div>
      <div class="update-toggle-row">
        <div class="update-copy">
          <span class="update-label"><HintTip label="点击刘海打开面板" text="关闭后仅通过快捷键或托盘图标打开面板" /></span>
        </div>
        <label class="switch" aria-label="点击刘海打开面板">
          <input v-model="settings.notchClickOpensPanel" type="checkbox" />
          <span class="switch-track"></span>
        </label>
      </div>
      <div class="update-toggle-row">
        <div class="update-copy">
          <span class="update-label"><HintTip label="全屏游戏 / 视频自动避让" text="检测到全屏或无边框全屏游戏/视频时自动隐藏灵动岛，并临时释放全局快捷键防止键位冲突；退出全屏自动恢复" /></span>
        </div>
        <label class="switch" aria-label="全屏游戏和视频自动避让">
          <input v-model="settings.hideInFullscreen" type="checkbox" />
          <span class="switch-track"></span>
        </label>
      </div>
    </div>

    <div v-show="settingsTab === 'general'" class="settings-section">
      <div class="section-title">模块按需显隐</div>
      <div class="update-toggle-row">
        <div class="update-copy">
          <span class="update-label"><HintTip label="剪贴板与文件暂存" text="关闭后隐藏顶栏剪贴板图标（文本 · 截图 · 文件）" /></span>
        </div>
        <label class="switch" aria-label="剪贴板与文件暂存">
          <input v-model="settings.enabledModules.clipboard" type="checkbox" />
          <span class="switch-track"></span>
        </label>
      </div>
      <div class="update-toggle-row">
        <div class="update-copy">
          <span class="update-label"><HintTip label="专注电台" text="关闭后隐藏顶栏电台音乐图标" /></span>
        </div>
        <label class="switch" aria-label="专注电台">
          <input v-model="settings.enabledModules.radio" type="checkbox" />
          <span class="switch-track"></span>
        </label>
      </div>
      <div class="update-toggle-row">
        <div class="update-copy">
          <span class="update-label"><HintTip label="消息与通知中心" text="关闭后隐藏底栏「消息」入口，界面更极简" /></span>
        </div>
        <label class="switch" aria-label="消息与通知中心">
          <input v-model="settings.enabledModules.notifications" type="checkbox" />
          <span class="switch-track"></span>
        </label>
      </div>
      <div class="update-toggle-row">
        <div class="update-copy">
          <span class="update-label"><HintTip label="累计打卡计数" text="关闭后隐藏「足迹」里的累计打卡分栏" /></span>
        </div>
        <label class="switch" aria-label="累计打卡计数">
          <input v-model="settings.enabledModules.counters" type="checkbox" />
          <span class="switch-track"></span>
        </label>
      </div>
    </div>
    <div v-show="settingsTab === 'general'" class="settings-section">
      <div class="section-title">声音与启动</div>
      <div class="update-toggle-row">
        <div class="update-copy">
          <span class="update-label"><HintTip label="通知提示音" text="番茄钟或休息结束时播放提示音" /></span>
        </div>
        <label class="switch" aria-label="通知提示音">
          <input v-model="settings.notificationSound" type="checkbox" />
          <span class="switch-track"></span>
        </label>
      </div>
      <div class="update-toggle-row">
        <div class="update-copy">
          <span class="update-label"><HintTip label="开机自动启动" text="系统启动时自动运行 FlowIsle" /></span>
        </div>
        <label class="switch" aria-label="开机自动启动">
          <input v-model="settings.autoLaunch" type="checkbox" />
          <span class="switch-track"></span>
        </label>
      </div>
    </div>

    <!-- 系统通知镜像 -->
    <div v-show="settingsTab === 'notifications' && !emailEditing" class="settings-section">
      <div class="section-title">系统与社交通知</div>
      <div class="setting-option-row unread-badge-row">
        <span class="update-label">未读提示<HintTip :text="activeUnreadBadgeHint" /></span>
        <div
          class="mode-toggle compact-seg"
          role="group"
          aria-label="未读消息提示样式"
          :style="{ '--seg-count': unreadBadgeOptions.length, '--seg-index': Math.max(0, unreadBadgeOptions.findIndex(o => o.id === (settings.unreadBadgeMode ?? 'off'))) }"
        >
          <span class="seg-pixel-thumb" aria-hidden="true" />
          <button
            v-for="opt in unreadBadgeOptions"
            :key="opt.id"
            type="button"
            class="mode-btn"
            :class="{ active: (settings.unreadBadgeMode ?? 'off') === opt.id }"
            :title="opt.hint"
            @click="settings.unreadBadgeMode = opt.id"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>
      <div class="update-toggle-row social-row">
        <div class="update-copy"><span class="update-label">微信 / QQ 提醒<HintTip text="仅弹出提醒，不保存到通知中心；系统通知可显示预览，任务栏闪烁提供补充提醒。点击打开应用。" /></span></div>
        <label class="switch" aria-label="微信和 QQ 提醒"><input v-model="settings.socialReminders" type="checkbox" /><span class="switch-track"></span></label>
      </div>
      <div class="update-toggle-row">
        <div class="update-copy">
          <span class="update-label">镜像 Windows 通知<HintTip text="记录到通知中心，并在岛上短暂提示；系统原生通知不受影响" /></span>
        </div>
        <label class="switch" aria-label="镜像 Windows 通知">
          <input v-model="settings.systemNotificationMirror" type="checkbox" />
          <span class="switch-track"></span>
        </label>
      </div>
      <div v-if="settings.systemNotificationMirror" class="setting-option-row">
        <span class="update-label">镜像范围</span>
        <div
          class="mode-toggle"
          :style="{ '--seg-count': 2, '--seg-index': settings.systemNotificationMirrorMode === 'selected' ? 1 : 0 }"
        >
          <span class="seg-pixel-thumb" aria-hidden="true" />
          <button
            type="button"
            class="mode-btn"
            :class="{ active: (settings.systemNotificationMirrorMode ?? 'all') === 'all' }"
            @click="settings.systemNotificationMirrorMode = 'all'"
          >
            全部
          </button>
          <button
            type="button"
            class="mode-btn"
            :class="{ active: settings.systemNotificationMirrorMode === 'selected' }"
            @click="settings.systemNotificationMirrorMode = 'selected'"
          >
            仅选中
          </button>
        </div>
      </div>
      <button
        v-if="settings.systemNotificationMirror"
        type="button"
        class="collapsible-row row-spaced"
        @click="sourcesExpanded = !sourcesExpanded"
      >
        <span class="update-copy">
          <span class="update-label">通知来源</span>
          <span class="update-hint">{{ sourceSummary }}</span>
        </span>
        <svg
          class="collapsible-chevron"
          :class="{ open: sourcesExpanded }"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      <div v-if="settings.systemNotificationMirror && sourcesExpanded" class="mirror-sources">
        <div class="mirror-sources-head">
          <span class="update-hint">
            {{ (settings.systemNotificationMirrorMode ?? 'all') === 'all' ? '点按来源可屏蔽' : '点按来源加入允许列表' }}
          </span>
          <button
            type="button"
            class="source-probe-btn"
            :disabled="sourcesProbing"
            @click="probeNotificationSources"
          >
            {{ sourcesProbing ? '检测中...' : '检测来源' }}
          </button>
        </div>
        <span v-if="sourcesStatus" class="source-status">{{ sourcesStatus }}</span>
        <span
          v-if="(settings.systemNotificationMirrorMode ?? 'all') === 'selected' && !(settings.systemNotificationAllowedApps ?? []).length"
          class="mirror-empty"
        >
          允许列表为空，当前不会镜像任何通知
        </span>
        <div class="mirror-chips">
          <button
            v-for="source in mirrorSources"
            :key="source"
            type="button"
            class="mirror-chip"
            :class="{
              muted: (settings.systemNotificationMirrorMode ?? 'all') === 'all' && isSourceMuted(source),
              selected: settings.systemNotificationMirrorMode === 'selected' && isSourceAllowed(source),
            }"
            @click="toggleSource(source)"
          >
            {{ source }}
          </button>
        </div>
        <span v-if="!mirrorSources.length" class="mirror-empty">
          还没有来源，收到通知或点「检测来源」后会出现
        </span>
      </div>
      <div class="update-toggle-row row-spaced">
        <div class="update-copy">
          <span class="update-label"><HintTip label="专注时静默" text="专注计时运行中，暂停系统通知和邮件的岛内提示，通知记录仍保留" /></span>
        </div>
        <label class="switch" aria-label="专注时静默">
          <input v-model="settings.systemNotificationSilentInFocus" type="checkbox" />
          <span class="switch-track"></span>
        </label>
      </div>
      <div class="dnd-card row-spaced" :class="{ warning: windowsDndMode === 'toasts-off', active: windowsDndMode === 'priority' || windowsDndMode === 'alarms' }">
        <div class="dnd-card-head">
          <span class="update-label">
            屏蔽 Windows 原生弹窗
            <span
              class="dnd-status-pill"
              :class="{
                active: windowsDndMode === 'priority' || windowsDndMode === 'alarms',
                warning: windowsDndMode === 'toasts-off',
              }"
            >
              {{ dndStatusLabel }}
            </span>
          </span>
          <div class="dnd-actions">
            <button type="button" class="source-probe-btn" :disabled="dndRefreshing" @click="refreshWindowsDndMode(true)">
              {{ dndRefreshing ? '检测中…' : '刷新' }}
            </button>
            <button type="button" class="source-probe-btn" @click="openFocusAssistSettings">
              系统设置
            </button>
          </div>
        </div>
        <span class="update-hint">{{ dndGuideText }}</span>
      </div>
      <span v-if="focusAssistStatus" class="source-status">{{ focusAssistStatus }}</span>
    </div>

    <!-- 邮箱通知 -->
    <div v-if="settingsTab === 'notifications'" class="settings-section email-settings-section">
      <EmailAccounts @editing="emailEditing = $event" />
    </div>

    <!-- 更新（FlowIsle 机内热更新） -->
    <div v-show="settingsTab === 'general'" class="settings-section">
      <div class="section-title">更新（FlowIsle）</div>
      <div class="setting-row">
        <div class="update-copy">
          <span class="update-label"><HintTip label="应用内更新" text="自动连接 yunmin311/flow-isle Release 检查新版，支持应用内校验下载并一键重启替换" /></span>
          <span class="update-status" :class="{ error: Boolean(forkUpdateStatus.startsWith('检查失败')) }">
            {{ forkUpdateStatus }}
          </span>
        </div>
        <div class="setting-actions">
          <button
            v-if="canInAppInstall"
            type="button"
            class="update-btn primary"
            :disabled="forkInstalling"
            @click="installForkUpdate"
          >
            {{ forkInstalling ? '更新中...' : '立即更新' }}
          </button>
          <button
            v-if="forkUpdateAvailable"
            type="button"
            class="update-btn"
            :disabled="forkInstalling"
            @click="openLatestRelease"
          >
            手动下载
          </button>
          <button
            type="button"
            class="update-btn"
            :disabled="forkChecking || forkInstalling"
            @click="checkForkUpdate(true)"
          >
            <span v-if="forkChecking" class="mini-spinner"></span>
            <span>{{ forkChecking ? '检查中...' : '检查更新' }}</span>
          </button>
        </div>
      </div>

      <div v-if="forkDownloadProgress" class="inapp-update-progress">
        <div class="inapp-progress-bar">
          <span :style="{ width: `${forkDownloadProgress.percent}%` }" />
        </div>
        <span class="inapp-progress-pct">{{ forkDownloadProgress.percent }}%</span>
      </div>

      <div v-if="forkUpdateAvailable && forkReleaseNotes" class="inapp-release-notes">
        <div class="inapp-notes-head">新版本更新内容</div>
        <pre class="inapp-notes-body">{{ forkReleaseNotes }}</pre>
      </div>
    </div>

    <!-- 外观 -->
    <div v-show="settingsTab === 'appearance'" class="settings-section">
      <div class="section-title">外观</div>
      <div class="slider-row">
        <label class="slider-label">灵动岛不透明度</label>
        <PixelSlider
          :min="0.2"
          :max="1"
          :step="0.01"
          :model-value="settings.islandOpacity"
          aria-label="灵动岛不透明度"
          @input="onSliderInput('islandOpacity', $event)"
          @commit="commitSettings()"
        />
        <span class="opacity-value"><StatNumber :value="Math.round(settings.islandOpacity * 100)" unit="%" :size="16" inline /></span>
      </div>
      <div class="slider-row">
        <label class="slider-label">面板不透明度</label>
        <PixelSlider
          :min="0.2"
          :max="1"
          :step="0.01"
          :model-value="settings.panelOpacity"
          aria-label="面板不透明度"
          @input="onSliderInput('panelOpacity', $event)"
          @commit="commitSettings()"
        />
        <span class="opacity-value"><StatNumber :value="Math.round(settings.panelOpacity * 100)" unit="%" :size="16" inline /></span>
      </div>
      <div class="opacity-hint">20% = 极透轻玻璃，100% = 完全实心不透底</div>
      <div class="group-divider" role="separator" aria-hidden="true"></div>

      <div class="slider-row">
        <label class="slider-label">灵动岛大小</label>
        <PixelSlider
          :min="0.5"
          :max="1.5"
          :step="0.1"
          :model-value="settings.islandScale"
          aria-label="灵动岛大小"
          @input="onSliderInput('islandScale', $event)"
          @commit="commitSettings()"
        />
        <span class="opacity-value"><StatNumber :value="Math.round(settings.islandScale * 100)" unit="%" :size="16" inline /></span>
      </div>

      <div class="group-divider" role="separator" aria-hidden="true"></div>

      <div class="section-subtitle panel-size-subtitle">面板尺寸<HintTip text="自由切换紧凑 / 标准 / 宽适，或微调面板宽高，调整后立即生效并居中对齐灵动岛" /></div>
      <div
        class="mode-toggle panel-size-toggle"
        role="group"
        aria-label="面板尺寸预设"
        :style="{ '--seg-count': PANEL_SIZE_PRESETS.length, '--seg-index': Math.max(0, activePanelPresetIndex) }"
      >
        <span v-if="activePanelPresetIndex >= 0" class="seg-pixel-thumb" aria-hidden="true" />
        <button
          v-for="preset in PANEL_SIZE_PRESETS"
          :key="preset.id"
          type="button"
          class="mode-btn"
          :class="{ active: settings.panelWidth === preset.width && settings.panelHeight === preset.height }"
          :title="`${preset.width} × ${preset.height}`"
          @click="applyPanelPreset(preset.width, preset.height)"
        >
          {{ preset.label }}
        </button>
      </div>
      <div class="slider-row">
        <label class="slider-label">面板宽度</label>
        <PixelSlider
          :min="PANEL_WIDTH_MIN"
          :max="PANEL_WIDTH_MAX"
          :step="4"
          :model-value="settings.panelWidth"
          aria-label="面板宽度"
          @input="onSliderInput('panelWidth', $event); syncPanelWindowSize(false)"
          @commit="syncPanelWindowSize(true); commitSettings()"
        />
        <span class="opacity-value"><StatNumber :value="settings.panelWidth" unit="px" :size="16" inline /></span>
      </div>
      <div class="slider-row">
        <label class="slider-label">面板高度</label>
        <PixelSlider
          :min="PANEL_HEIGHT_MIN"
          :max="PANEL_HEIGHT_MAX"
          :step="4"
          :model-value="settings.panelHeight"
          aria-label="面板高度"
          @input="onSliderInput('panelHeight', $event); syncPanelWindowSize(false)"
          @commit="syncPanelWindowSize(true); commitSettings()"
        />
        <span class="opacity-value"><StatNumber :value="settings.panelHeight" unit="px" :size="16" inline /></span>
      </div>
    </div>

    <!-- 标语 -->
    <div v-show="settingsTab === 'focus'" class="settings-section">
      <div class="section-title">标语</div>
      <textarea
        class="motto-editor"
        rows="4"
        placeholder="每行一条自定义标语，留空使用默认"
        v-model="mottoDraft"
        @input="commitMottoDraft()"
        @focus="mottoEditing = true"
        @blur="mottoEditing = false; commitMottoDraft(true)"
      ></textarea>
      <div class="motto-hint">空闲时在灵动岛轮播显示；每行一条，清空恢复默认</div>
    </div>
    <div v-show="settingsTab === 'focus'" class="settings-section">
      <div class="section-title">番茄钟</div>
      <div class="duration-grid">
        <div class="duration-cell">
          <label class="duration-label">专注</label>
          <div class="stepper">
            <button class="stepper-btn" @click="triggerPixelBurstFromEvent($event, 'accent', 4); settings.focusDuration = Math.max(5, Math.floor((settings.focusDuration - 1) / 5) * 5)">−</button>
            <span class="stepper-value"><StatNumber :value="settings.focusDuration" :size="16" class="stepper-pixel-num" /></span>
            <button class="stepper-btn" @click="triggerPixelBurstFromEvent($event, 'accent', 4); settings.focusDuration = Math.min(120, Math.ceil((settings.focusDuration + 1) / 5) * 5)">+</button>
          </div>
          <span class="duration-unit">分</span>
        </div>
        <div class="duration-cell">
          <label class="duration-label">休息</label>
          <div class="stepper">
            <button class="stepper-btn" @click="triggerPixelBurstFromEvent($event, 'break', 4); settings.breakDuration = Math.max(1, settings.breakDuration - 1)">−</button>
            <span class="stepper-value"><StatNumber :value="settings.breakDuration" :size="16" class="stepper-pixel-num" /></span>
            <button class="stepper-btn" @click="triggerPixelBurstFromEvent($event, 'break', 4); settings.breakDuration = Math.min(30, settings.breakDuration + 1)">+</button>
          </div>
          <span class="duration-unit">分</span>
        </div>
      </div>
      <div class="duration-grid daily-target-grid">
        <div class="duration-cell">
          <label class="duration-label">每日番茄目标</label>
          <div class="stepper">
            <button
              type="button"
              class="stepper-btn"
              aria-label="减少每日番茄目标"
              :disabled="settings.dailyPomodoroTarget <= 1"
              @click="stepDailyTarget(-1)"
            >−</button>
            <span class="stepper-value"><StatNumber :value="settings.dailyPomodoroTarget" :size="16" class="stepper-pixel-num" /></span>
            <button
              type="button"
              class="stepper-btn"
              aria-label="增加每日番茄目标"
              :disabled="settings.dailyPomodoroTarget >= 24"
              @click="stepDailyTarget(1)"
            >+</button>
          </div>
          <span class="duration-unit">颗</span>
        </div>
      </div>
    </div>

    <!-- 快捷操作 -->
    <div v-show="settingsTab === 'general'" class="settings-section">
      <div class="section-title">快捷操作</div>
      <div class="shortcut-row">
        <span class="shortcut-label">打开面板</span>
        <button
          class="shortcut-recorder"
          :class="{ recording: isRecording }"
          @click="startRecording"
          tabindex="0"
        >
          <span v-if="isRecording" class="recording-hint">按下组合键...</span>
          <span v-else>{{ formatShortcut(settings.shortcutKey) }}</span>
        </button>
        <div class="shortcut-quick-actions">
          <button
            v-if="settings.shortcutKey !== 'Control+Alt+F'"
            type="button"
            class="shortcut-chip-btn"
            title="切换为不易与游戏冲突的 Ctrl+Alt+F"
            @click="settings.shortcutKey = 'Control+Alt+F'"
          >
            防冲突键
          </button>
          <button
            v-if="settings.shortcutKey"
            type="button"
            class="shortcut-chip-btn"
            title="彻底关闭全局快捷键（仅点击灵动岛或托盘打开）"
            @click="settings.shortcutKey = ''"
          >
            停用
          </button>
        </div>
        <span class="shortcut-hint" v-if="!isRecording">全屏游戏时会自动释放快捷键；若窗口化游戏冲突可点「防冲突键」或「停用」</span>
      </div>
    </div>

    <!-- 新手指引 -->
    <div v-show="settingsTab === 'general'" class="settings-section">
      <div class="section-title">新手指引</div>
      <div class="setting-row">
        <div class="update-copy">
          <span class="update-label"><HintTip label="像素伙伴新手指引" text="20 秒交互导览：伙伴选择、三大手势、快捷键与实时风格微调" /></span>
        </div>
        <div class="setting-actions">
          <button type="button" class="update-btn" @click="emit('openOnboarding')">查看指引</button>
        </div>
      </div>
    </div>

    <!-- 重置 -->
    <div v-show="settingsTab === 'general'" class="settings-section">
      <div class="section-title">重置</div>
      <div class="setting-row">
        <div class="update-copy">
          <span class="update-label"><HintTip label="恢复默认设置" text="主题、透明度、显示模式、快捷键与标语" /></span>
        </div>
        <div class="setting-actions reset-actions">
          <span role="status"><span v-if="resetFeedback" class="reset-feedback">已恢复全部默认设置</span></span>
          <button type="button" class="update-btn danger" @click="resetAllSettings">
            {{ resetFeedback ? '已恢复默认' : '恢复默认设置' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 色彩主题 -->
    <div v-show="settingsTab === 'appearance'" class="settings-section">
      <div class="section-title">色彩主题</div>
      <div class="theme-grid">
        <button
          v-for="theme in presetThemes"
          :key="theme.id"
          class="theme-card"
          :class="{ active: settings.activeThemeId === theme.id }"
          @click="settings.activeThemeId = theme.id; triggerPixelBurstFromEvent($event, 'accent', 7)"
        >
          <div
            class="theme-preview"
            aria-hidden="true"
            :style="{
              background: isDarkPreview ? theme.darkShell : theme.lightShell,
            }"
          >
            <span
              class="preview-card"
              :style="{
                background: isDarkPreview ? theme.darkSurface : theme.lightSurface,
              }"
            >
              <span class="preview-pill" :style="{ background: isDarkPreview ? theme.darkFocusColor : theme.focusColor }"></span>
              <span class="preview-block" :style="{ background: isDarkPreview ? theme.darkBreakColor : theme.breakColor }"></span>
            </span>
          </div>
          <span class="theme-name">{{ theme.name }}</span>
          <span v-if="settings.activeThemeId === theme.id" class="theme-check">✓</span>
        </button>
      </div>
    </div>
    <!-- 关于弹窗：Teleport 到 body，既保证单根节点又不被 .settings-page.blurred 虚化 -->
    <Teleport to="body">
      <AboutDialog v-if="showAbout" @close="showAbout = false" />
    </Teleport>
  </div>
</template>

<style scoped>
@reference "../styles.css";

.settings-page {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
  color: var(--v2-ink);
}

#app .panel-root .settings-page {
  gap: 8px;
}

.settings-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0;
  flex-shrink: 0;
}

.back-btn {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line);;
  color: var(--v2-secondary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
}

.back-btn:hover {
  background: var(--ui-hover);
  border-color: var(--v2-muted);
  color: var(--v2-ink);
}

.about-btn {
  height: 28px;
  padding: 0 9px;
  border-radius: 8px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
  color: var(--v2-secondary);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 550;
  font-variant-numeric: tabular-nums;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
}

.about-btn:hover {
  background: var(--v2-accent-soft);
  border-color: color-mix(in srgb, var(--v2-accent) 32%, transparent);
  color: var(--v2-accent);
}

.settings-section {
  flex-shrink: 0;
}

#app .panel-root .settings-page .settings-section {
  padding-block: 10px;
}

#app .panel-root .settings-page .section-title {
  display: flex;
  line-height: 1.4;
  margin-bottom: 5px;
}

#app .panel-root .settings-page .section-subtitle {
  display: flex;
  align-items: center;
  gap: 4px;
  line-height: 1.4;
  margin: 6px 0 4px;
}

.mode-btn {
  appearance: none;
  line-height: 1;
  height: 28px;
  cursor: pointer;
  white-space: nowrap;
}

/* 分段控件 / 页签微反馈：hover 由全局负责，这里只补 120ms 按压回弹（不改既有像素步进配色） */
#app .panel-root .settings-page .mode-btn {
  transition: color 130ms ease, transform 120ms ease;
}

#app .panel-root .settings-page .material-toggle .mode-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 0 4px;
  white-space: nowrap;
}

.material-icon {
  flex: none;
}

#app .panel-root .settings-tabs button {
  transition: color 130ms steps(3, end), transform 120ms ease;
}

#app .panel-root .settings-page .mode-btn:active,
#app .panel-root .settings-tabs button:active {
  transform: scale(0.97);
}

/* 更新 */
.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.setting-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.reset-actions {
  flex-direction: column;
  align-items: flex-end;
  gap: 0;
}

.reset-feedback {
  display: block;
  margin-bottom: 4px;
  padding: 2px 6px;
  border: 1px solid color-mix(in srgb, var(--break-color) 32%, var(--v2-line));
  border-radius: 5px;
  background: color-mix(in srgb, var(--break-color) 10%, var(--v2-surface));
  color: var(--break-color);
  font-size: 11px;
  white-space: nowrap;
}

.update-toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 4px 0;
}

.update-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.update-label {
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.35;
  color: var(--v2-ink);
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.dnd-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 11px;
  border-radius: 10px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line);
}

.dnd-card.active {
  border-color: color-mix(in srgb, var(--v2-break) 36%, var(--v2-line));
}

.dnd-card.warning {
  border-color: color-mix(in srgb, var(--v2-alert) 48%, var(--v2-line));
}

.dnd-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.dnd-actions {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.dnd-status-pill {
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--v2-surface);
  border: 1px solid var(--v2-line);
  color: var(--v2-muted);
  line-height: 1.35;
}

.dnd-status-pill.active {
  background-color: color-mix(in srgb, var(--v2-break) 14%, transparent);
  border-color: color-mix(in srgb, var(--v2-break) 38%, var(--v2-line));
  color: var(--v2-break);
}

.dnd-status-pill.warning {
  background-color: color-mix(in srgb, var(--v2-alert) 15%, transparent);
  border-color: color-mix(in srgb, var(--v2-alert) 44%, var(--v2-line));
  color: var(--v2-alert);
}

.update-hint {
  font-size: 10.5px;
  line-height: 1.4;
  color: var(--v2-muted);
}

.switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  width: 42px;
  height: 24px;
  flex-shrink: 0;
  cursor: pointer;
}

.switch input {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}

.switch-track {
  position: relative;
  width: 42px;
  height: 24px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--v2-ink) 8%, transparent);
  border: 1px solid var(--v2-line);
  box-shadow: none;
  transition: background-color 180ms ease, border-color 180ms ease;
}

.switch-track::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 7px;
  width: 3px;
  height: 3px;
  transform: translateY(-50%);
  background: var(--v2-on-accent);
  opacity: 0;
  transition: opacity 140ms steps(2, end);
}

.switch-track::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 16px;
  height: 16px;
  border-radius: 4px;
  background-color: var(--v2-surface);
  background-image: var(--pixel-dither);
  border: 1px solid var(--v2-line);
  box-shadow: var(--pixel-keycap);
  transition: transform 200ms cubic-bezier(0.22, 1.08, 0.36, 1), background-color 180ms ease, border-color 160ms ease;
}

.switch input:checked + .switch-track {
  background-color: var(--focus-color);
  background-image: var(--pixel-dither);
  border-color: color-mix(in srgb, #000 18%, var(--focus-color));
  box-shadow: inset 0 1px 2px color-mix(in srgb, #000 22%, transparent);
}

.switch input:checked + .switch-track::before {
  opacity: 0.88;
}

.switch input:checked + .switch-track::after {
  transform: translate3d(18px, 0, 0);
  background-color: var(--v2-on-accent);
  border-color: color-mix(in srgb, #000 14%, transparent);
}

.switch input:focus-visible + .switch-track {
  outline: 2px solid color-mix(in srgb, var(--focus-color) 80%, white);
  outline-offset: 2px;
}

.mirror-sources {
  margin-top: 8px;
}

.mirror-sources-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.source-probe-btn {
  flex-shrink: 0;
  border: none;
  background: transparent;
  color: var(--v2-accent);
  font-size: 11px;
  font-family: inherit;
  padding: 2px 5px;
  border-radius: 4px;
  cursor: pointer;
  white-space: nowrap;
}

.source-probe-btn:hover {
  background: var(--ui-well);
}

.source-probe-btn:disabled {
  opacity: 0.5;
  cursor: default;
}

.source-status {
  display: block;
  margin-top: 4px;
  font-size: 11px;
  color: var(--v2-muted);
}

.row-spaced {
  margin-top: 8px;
}

.setting-option-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 8px;
}

.mirror-empty {
  display: block;
  margin-top: 4px;
  font-size: 11px;
  color: var(--v2-muted);
}

.mirror-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}

.mirror-chip {
  appearance: none;
  max-width: 170px;
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid var(--v2-line);;
  background: var(--ui-well);
  color: var(--v2-secondary);
  font-size: 11px;
  font-family: inherit;
  line-height: 1.4;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: all 0.15s ease;
}

.mirror-chip:hover {
  background: var(--ui-well);
  color: var(--v2-ink);
}

.mirror-chip.muted {
  border-style: dashed;
  color: var(--v2-muted);
  text-decoration: line-through;
}

.mirror-chip.muted:hover {
  color: var(--v2-secondary);
}

.mirror-chip.selected {
  border-color: color-mix(in srgb, var(--focus-color) 55%, transparent);
  background: color-mix(in srgb, var(--focus-color) 12%, transparent);
  color: color-mix(in srgb, var(--focus-color) 85%, #fff);
}

.mirror-chip.selected:hover {
  background: color-mix(in srgb, var(--focus-color) 18%, transparent);
  color: color-mix(in srgb, var(--focus-color) 95%, #fff);
}

.collapsible-row {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  font-family: inherit;
}

.collapsible-row:hover .update-label {
  color: var(--v2-ink);
}

.collapsible-chevron {
  width: 14px;
  height: 14px;
  margin-right: 3px;
  color: var(--v2-muted);
  flex-shrink: 0;
  transition: transform 0.2s ease;
}

.collapsible-chevron.open {
  transform: rotate(180deg);
}

.email-form {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 6px;
}

.email-input {
  width: 100%;
  box-sizing: border-box;
  padding: 7px 10px;
  border-radius: 7px;
  border: 1px solid var(--v2-line);;
  background: var(--ui-well);
  color: var(--v2-ink);
  font-size: 12px;
  font-family: inherit;
  outline: none;
  transition: border-color 0.15s ease, background 0.15s ease;
}

.email-input::placeholder {
  color: var(--v2-muted);
}

.email-input:focus {
  border-color: color-mix(in srgb, var(--focus-color) 50%, transparent);
  background: var(--ui-well);
}

.email-provider-options {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.email-provider-option {
  padding: 5px 10px;
  border-radius: 999px;
  border: 1px solid var(--v2-line);;
  background: var(--ui-well);
  color: var(--v2-secondary);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  transition: all 0.15s ease;
}

.email-provider-option:hover {
  background: var(--ui-well);
  color: var(--v2-ink);
}

.email-provider-option.active {
  background-color: var(--focus-color);
  background-image: var(--pixel-dither);
  border-color: color-mix(in srgb, #000 18%, var(--focus-color));
  box-shadow: var(--pixel-bevel-sm);
  color: var(--v2-on-accent);
}

.email-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}

.email-status {
  margin-top: 2px;
  font-size: 11px;
  color: var(--v2-muted);
  line-height: 1.4;
}

.email-status.error {
  color: var(--v2-danger);
}

.email-status.success {
  color: var(--v2-break);
}

.email-hint {
  margin-top: 3px;
  padding-top: 6px;
  border-top: 1px solid var(--v2-line);
  font-size: 10.5px;
  color: var(--v2-muted);
  line-height: 1.4;
}

.update-action-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
  min-width: 0;
}

.update-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 28px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid var(--v2-line);;
  background: var(--ui-well);
  color: var(--v2-ink);
  font-size: 12px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
  transition: background 0.2s ease, border-color 0.2s ease, color 0.2s ease;
}

.update-btn:hover:not(:disabled) {
  background: var(--ui-hover);
  border-color: var(--v2-muted);
  color: var(--v2-ink);
}

.update-btn.primary {
  background-color: var(--focus-color);
  background-image: var(--pixel-dither);
  border-color: color-mix(in srgb, #000 18%, var(--focus-color));
  box-shadow: var(--pixel-bevel-sm);
  color: var(--v2-on-accent);
}

.update-btn.danger {
  background: rgba(248, 113, 113, 0.06);
  border-color: rgba(248, 113, 113, 0.22);
  color: rgba(248, 113, 113, 0.9);
}

.update-btn.danger:hover:not(:disabled) {
  background: color-mix(in srgb, var(--v2-danger) 14%, transparent);
  border-color: color-mix(in srgb, var(--v2-danger) 38%, transparent);
  color: var(--v2-danger);
}

.update-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.update-status {
  margin-top: 4px;
  font-size: 11px;
  line-height: 1.45;
  color: var(--v2-muted);
  min-width: 0;
  white-space: pre-wrap;
  word-break: break-word;
}

.update-status.success {
  color: var(--v2-break);
}

.update-status.error {
  color: var(--v2-danger);
}

.update-recovery {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 7px;
  font-size: 10px;
  line-height: 1.4;
  color: var(--v2-muted);
}

.update-link-btn {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--focus-color);
  font: inherit;
  font-weight: 700;
  padding: 2px 0;
  cursor: pointer;
}

.update-link-btn:hover {
  color: color-mix(in srgb, var(--focus-color) 72%, white);
}

.mini-spinner {
  width: 11px;
  height: 11px;
  border: 2px solid var(--v2-line);;
  border-top-color: currentColor;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

/* 外观 - 滑块行 */
.slider-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.slider-row + .slider-row {
  margin-top: 4px;
}

.slider-label {
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.4;
  color: var(--v2-ink);
  width: 100px;
  flex-shrink: 0;
  white-space: nowrap;
}

#app .panel-root .settings-page .opacity-hint {
  margin-top: 4px;
  line-height: 1.4;
}

/* 组内细分隔线：与区块内容左右边缘齐平，不外溢 */
.group-divider {
  height: 0;
  margin: 8px 0;
  border: 0;
  border-top: 1px solid var(--v2-line);
}

.opacity-value {
  display: inline-flex;
  align-items: baseline;
  justify-content: flex-end;
  color: var(--v2-secondary);
  min-width: 48px;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

/* 单位占固定宽度，百分比与像素读数的数字列才能上下对齐 */
.opacity-value :deep(.number-unit) {
  min-width: 13px;
  text-align: left;
}

@media (prefers-reduced-motion: reduce) {
  #app .panel-root .settings-page .mode-btn,
  #app .panel-root .settings-tabs button {
    transition: none;
  }

  #app .panel-root .settings-page .mode-btn:active,
  #app .panel-root .settings-tabs button:active {
    transform: none;
  }
}

@media (max-width: 349px) {
  .slider-label {
    width: 88px;
  }
}

/* 番茄钟 */
.duration-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

@media (max-width: 349px) {
  .duration-grid {
    grid-template-columns: 1fr;
  }
}

.duration-cell {
  display: flex;
  align-items: center;
  gap: 8px;
}

.duration-label {
  font-size: 12px;
  color: var(--v2-secondary);
  flex-shrink: 0;
}

.stepper {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  background-color: var(--ui-well);
  background-image: var(--pixel-dot-grid);
  border: 1px solid var(--v2-line);
  border-radius: 8px;
  box-shadow: var(--pixel-lcd-well);
}

.stepper-btn {
  background: var(--v2-surface);
  border: 1px solid var(--v2-line);
  border-radius: 5px;
  box-shadow: var(--pixel-keycap);
  color: var(--v2-secondary);
  font-size: 13px;
  font-weight: 700;
  width: 24px;
  height: 24px;
  cursor: pointer;
  transition: background 140ms ease, color 140ms ease, transform 120ms ease;
  display: flex;
  align-items: center;
  justify-content: center;
}

.stepper-btn:hover {
  background: var(--ui-hover);
  border-color: color-mix(in srgb, var(--v2-accent) 34%, var(--v2-line));
  color: var(--v2-ink);
}

.stepper-btn:active {
  transform: translate3d(0, 1px, 0);
  box-shadow: var(--pixel-keycap-pressed);
}

.stepper-value {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--v2-accent);
  min-width: 34px;
  padding: 0 4px;
}

.stepper-pixel-num {
  min-height: 16px;
}

.duration-unit {
  font-size: 11px;
  color: var(--v2-muted);
}

.daily-target-grid {
  grid-template-columns: minmax(0, 1fr);
  margin-top: 10px;
}

.stepper-btn:disabled {
  opacity: 0.4;
  cursor: default;
  transform: none;
}

/* 快捷操作 */
.shortcut-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 2px;
}

.shortcut-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--v2-ink);
}

.shortcut-recorder {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 112px;
  height: 26px;
  padding: 0 9px;
  border: 1px solid var(--v2-line);;
  border-radius: 6px;
  background: var(--ui-well);
  color: var(--v2-ink);
  font-size: 12px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
  transition: all 0.2s;
}

.shortcut-recorder:hover {
  background: var(--ui-hover);
  border-color: var(--v2-muted);
}

.shortcut-recorder.recording {
  border-color: var(--focus-color);
  background: color-mix(in srgb, var(--focus-color) 15%, transparent);
  box-shadow: 0 0 0 1px var(--focus-color);
  animation: recorder-pulse 1.2s ease-in-out infinite;
}

@keyframes recorder-pulse {
  0%, 100% { box-shadow: 0 0 0 1px var(--focus-color); }
  50% { box-shadow: 0 0 0 2px var(--focus-color), 0 0 8px color-mix(in srgb, var(--focus-color) 40%, transparent); }
}

.recording-hint {
  color: var(--focus-color);
  font-weight: 500;
}

.shortcut-hint {
  font-size: 9.5px;
  color: var(--v2-muted);
  white-space: nowrap;
}

/* 主题 */
.theme-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.theme-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 8px 6px;
  border-radius: 10px;
  border: 1px solid var(--v2-line-soft);
  background: var(--ui-well);
  cursor: pointer;
  transition: border-color 160ms ease, background-color 160ms ease, box-shadow 160ms ease;
  text-align: center;
}

.theme-card:hover {
  background: var(--v2-surface);
  border-color: var(--v2-line);
}

.theme-card.active {
  background: var(--v2-surface);
  border-color: color-mix(in srgb, var(--v2-accent) 68%, transparent);
  box-shadow:
    var(--floating-pill-shadow),
    0 0 0 1px color-mix(in srgb, var(--v2-accent) 18%, transparent);
}

.theme-preview {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 28px;
  padding: 4px;
  border-radius: 7px;
  border: 1px solid var(--v2-line-soft);
  box-shadow: inset 0 1px 0 var(--v2-specular);
}

.preview-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 5px;
  width: 100%;
  height: 100%;
  padding: 0 6px;
  border-radius: 4px;
  border: 1px solid var(--v2-line-soft);
}

.preview-pill {
  flex: 1;
  height: 7px;
  border-radius: 2px;
}

.preview-block {
  width: 7px;
  height: 7px;
  border-radius: 2px;
  flex-shrink: 0;
}

.theme-name {
  font-size: 10px;
  color: var(--v2-ink);
  line-height: 1.2;
  white-space: nowrap;
}

.theme-check {
  position: absolute;
  top: 2px;
  right: 4px;
  font-size: 10px;
  color: var(--focus-color);
  font-weight: 700;
}

.settings-page::-webkit-scrollbar { width: 4px; }
.settings-page::-webkit-scrollbar-track { background: transparent; }
.settings-page::-webkit-scrollbar-thumb { background: var(--ui-hover); border-radius: 2px; }

/* 毛玻璃模糊效果 */
.settings-page.blurred {
  filter: blur(8px);
  opacity: 0.7;
  transition: filter 0.2s ease-out, opacity 0.2s ease-out;
}
.motto-editor {
  width: 100%;
  box-sizing: border-box;
  resize: vertical;
  min-height: 76px;
  border: 1px solid var(--v2-line);;
  background: var(--ui-well);
  border-radius: 8px;
  color: inherit;
  font: inherit;
  font-size: 11px;
  line-height: 1.6;
  padding: 8px 9px;
  outline: none;
}

.motto-editor:focus {
  border-color: var(--v2-muted);
}

.motto-hint {
  margin-top: 4px;
}

.unread-badge-row {
  margin-top: 0;
  padding: 2px 0 10px;
  border-bottom: 1px solid var(--v2-line-soft);
  margin-bottom: 6px;
}

#app .panel-root .settings-page .panel-size-subtitle {
  margin-top: 0;
}

.panel-size-toggle {
  margin-bottom: 6px;
}

.shortcut-quick-actions {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.shortcut-chip-btn {
  height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--v2-line);
  background: var(--ui-well);
  color: var(--v2-secondary);
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 550;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
}

.shortcut-chip-btn:hover {
  background: var(--ui-hover);
  color: var(--v2-ink);
  border-color: color-mix(in srgb, var(--v2-accent) 32%, var(--v2-line));
}

.inapp-update-progress {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}

.inapp-progress-bar {
  flex: 1;
  height: 5px;
  border-radius: 3px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
  overflow: hidden;
}

.inapp-progress-bar > span {
  display: block;
  height: 100%;
  background: var(--v2-accent);
  transition: width 200ms ease;
}

.inapp-progress-pct {
  font-size: 10.5px;
  font-weight: 650;
  color: var(--v2-accent);
  font-variant-numeric: tabular-nums;
  min-width: 32px;
  text-align: right;
}

.inapp-release-notes {
  margin-top: 8px;
  padding: 8px 10px;
  border-radius: 9px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
}

.inapp-notes-head {
  font-size: 10.5px;
  font-weight: 650;
  color: var(--v2-secondary);
  margin-bottom: 5px;
}

.inapp-notes-body {
  margin: 0;
  max-height: 112px;
  overflow-y: auto;
  font-family: var(--font-ui);
  font-size: 10.5px;
  line-height: 1.55;
  color: var(--v2-ink);
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
