<script setup lang="ts">
import { onMounted, onUnmounted, ref, computed, watch, nextTick, defineAsyncComponent, type Component } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { emit, listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow'
import { useTimerBridge } from '../composables/useTimerBridge'
import { useSettings } from '../composables/useSettings'
import { useNotifications } from '../composables/useNotifications'
import { startScreenshotCollection } from '../composables/useScreenshots'
import { startClipboardHistory } from '../composables/useClipboardHistory'
import { startFileShelf } from '../composables/useFileShelf'
import { useTaskReminders } from '../composables/useTaskReminders'
import { useTasks, isTaskDoneOnDate, todayString } from '../composables/useTasks'
import { useTaskGroups } from '../composables/useTaskGroups'
import { useMemos } from '../composables/useMemos'
import { useDailyStats } from '../composables/useDailyStats'
import { useCounters } from '../composables/useCounters'
import { useAchievements } from '../composables/useAchievements'
import { useRadio } from '../composables/useRadio'
import { useCompanion } from '../composables/useCompanion'
import { installGlobalPixelSpark } from '../utils/pixelSpark'
import TaskArea from './TaskArea.vue'
import PanelTitleBar from './PanelTitleBar.vue'
import LiquidGlassBackdrop from '../components/LiquidGlassBackdrop.vue'

type PanelViewKey = 'tasks' | 'todo' | 'taskDetail' | 'settings' | 'memos' | 'stats' | 'radio' | 'notifications' | 'clipboard'
type AsyncPanelViewKey = Exclude<PanelViewKey, 'tasks'>

const loadedViews = new Set<PanelViewKey>(['tasks'])
const viewPreloaders: Partial<Record<AsyncPanelViewKey, () => Promise<unknown>>> = {}

function registerAsyncView<T extends Component>(
  key: AsyncPanelViewKey,
  loader: () => Promise<{ default: T }>,
): T {
  let pending: Promise<{ default: T }> | null = null
  const load = (): Promise<{ default: T }> => {
    if (!pending) {
      pending = loader().then((mod) => {
        loadedViews.add(key)
        return mod
      })
    }
    return pending
  }
  viewPreloaders[key] = load
  return defineAsyncComponent(load)
}

// 非首屏重页面按需异步加载，同时支持启动后闲时预热与切页前就绪等待，消除首次切页空闪/抽搐
const TodoPage = registerAsyncView('todo', () => import('./TodoPage.vue'))
const TaskDetailPage = registerAsyncView('taskDetail', () => import('./TaskDetailPage.vue'))
const SettingsPage = registerAsyncView('settings', () => import('./SettingsPage.vue'))
const MemoPage = registerAsyncView('memos', () => import('./MemoPage.vue'))
const StatsPage = registerAsyncView('stats', () => import('./StatsPage.vue'))
const RadioPage = registerAsyncView('radio', () => import('./RadioPage.vue'))
const NotificationsPage = registerAsyncView('notifications', () => import('./NotificationsPage.vue'))
const ClipboardPage = registerAsyncView('clipboard', () => import('./ClipboardPage.vue'))
const OnboardingGuide = defineAsyncComponent(() => import('./OnboardingGuide.vue'))

interface PanelTransitionMetrics {
  island_x: number
  island_y: number
  island_width: number
  island_height: number
  panel_x: number
  panel_y: number
  panel_width: number
  panel_height: number
}

const { startBridge } = useTimerBridge()
const { settings, settingsReady, activeTheme, resolvedColorMode } = useSettings()
const backdropRef = ref<InstanceType<typeof LiquidGlassBackdrop> | null>(null)
const panelLive = ref(false)
let panelTransitionGeneration = 0

const shellTintHex = computed(() =>
  resolvedColorMode.value === 'dark' ? activeTheme.value.darkShell : activeTheme.value.lightShell,
)
const shellAccentHex = computed(() =>
  resolvedColorMode.value === 'dark' ? activeTheme.value.darkFocusColor : activeTheme.value.focusColor,
)
const showOnboarding = ref(false)
let onboardingAutoChecked = false

watch(
  settingsReady,
  (ready) => {
    if (!ready || onboardingAutoChecked) return
    onboardingAutoChecked = true
    if (!settings.value.onboardingCompleted) {
      showOnboarding.value = true
    }
  },
  { immediate: true },
)

function onOnboardingComplete() {
  showOnboarding.value = false
  if (currentView.value !== 'tasks') {
    navigateTo('tasks')
  }
}
// 面板启动即开始记录番茄通知，避免通知页未打开时漏记
const { unreadCount } = useNotifications()
void startScreenshotCollection()
void startClipboardHistory()
void startFileShelf()
// 每日任务 repeatTime 到点提醒
useTaskReminders()
const { tasks } = useTasks()
const { memos } = useMemos()
const { statsSection } = useCompanion()
const { clearError: clearRadioError } = useRadio()

const pendingTodoCount = computed(() =>
  tasks.value.filter(t => !isTaskDoneOnDate(t, todayString.value)).length,
)
const totalMemoCount = computed(() => memos.value.length)

function emitIslandTelemetry() {
  emit('island-telemetry-update', {
    unreadCount: unreadCount.value,
  }).catch(() => {})
}

watch(unreadCount, () => {
  emitIslandTelemetry()
})

function clearDocumentSelection() {
  try {
    window.getSelection()?.removeAllRanges()
  } catch {
    // ignore
  }
}

function prewarmPanelData() {
  useTaskGroups()
  useDailyStats()
  useCounters()
  useAchievements()
  useCompanion()
}

prewarmPanelData()

const prewarmViewOrder: AsyncPanelViewKey[] = [
  'todo',
  'memos',
  'notifications',
  'stats',
  'clipboard',
  'radio',
  'settings',
  'taskDetail',
]
let prewarmTimer: number | null = null
let prewarmCancelled = false

function schedulePrewarmViews() {
  if (typeof window === 'undefined') return
  prewarmCancelled = false
  let idx = 0
  const runNext = () => {
    if (prewarmCancelled || idx >= prewarmViewOrder.length) return
    const key = prewarmViewOrder[idx++]
    const loader = viewPreloaders[key]
    const scheduleFollowup = () => {
      if (prewarmCancelled || idx >= prewarmViewOrder.length) return
      prewarmTimer = window.setTimeout(runNext, 60)
    }
    if (!loader || loadedViews.has(key)) {
      scheduleFollowup()
      return
    }
    void loader().catch(() => {}).finally(scheduleFollowup)
  }
  prewarmTimer = window.setTimeout(runNext, 360)
}


const PANEL_CLOSE_DURATION = 235
const CLOSE_FALLBACK_BUFFER = 110
const IS_MACOS = navigator.userAgent.toLowerCase().includes('mac')


const currentView = ref<PanelViewKey>('tasks')
const lastWorkspaceTab = ref<'todo' | 'memos'>('todo')
const lastPrimaryView = ref<'tasks' | 'todo' | 'memos' | 'notifications' | 'stats'>('tasks')
const notificationFocusRequest = ref<{ recordId?: string; openSource?: boolean; destination?: 'timer'; focusMissed?: boolean }>()
const panelContent = ref<HTMLElement | null>(null)
let notificationRouteFocus: string | undefined
const viewScrollMemory = new Map<string, number>()

const viewOrder: Record<string, number> = {
  tasks: 0,
  todo: 1,
  taskDetail: 1,
  memos: 1,
  notifications: 2,
  stats: 3,
  clipboard: 4,
  radio: 5,
  settings: 6,
}

function pulsePanelGlass(ms = 240) {
  panelSettling.value = true
  if (settleTimer !== null) window.clearTimeout(settleTimer)
  settleTimer = window.setTimeout(() => {
    panelSettling.value = false
    settleTimer = null
  }, ms)
}

const isUtilityView = computed(() => currentView.value === 'radio' || currentView.value === 'settings' || currentView.value === 'clipboard')
const isWorkspaceView = computed(() => currentView.value === 'todo' || currentView.value === 'memos')

const activeNavKey = computed(() => {
  if (currentView.value === 'todo' || currentView.value === 'memos' || currentView.value === 'taskDetail') {
    return 'workspace'
  }
  return currentView.value
})

watch(
  () => settings.value.enabledModules,
  (mods) => {
    if (!mods) return
    if (!mods.clipboard && currentView.value === 'clipboard') navigateTo('tasks')
    else if (!mods.radio && currentView.value === 'radio') navigateTo('tasks')
    else if (!mods.notifications && currentView.value === 'notifications') navigateTo('tasks')
  },
  { deep: true },
)

const visibleNavItems = computed(() =>
  navItems.filter(item => item.key !== 'notifications' || settings.value.enabledModules?.notifications !== false),
)

const activeNavIndex = computed(() => {
  const idx = visibleNavItems.value.findIndex(item => item.key === activeNavKey.value)
  return idx >= 0 ? idx : 0
})
const navGliding = ref(false)
const navSlideDir = ref<1 | -1>(1)
const viewSlideDir = ref<1 | -1>(1)
const viewEnterClass = ref('')
let navGlideTimer: number | null = null
let viewEnterTimer: number | null = null
let navSeq = 0

function triggerNavGlide(dir: 1 | -1) {
  navSlideDir.value = dir
  navGliding.value = true
  if (navGlideTimer !== null) window.clearTimeout(navGlideTimer)
  navGlideTimer = window.setTimeout(() => {
    navGliding.value = false
    navGlideTimer = null
  }, 240)
}

function triggerViewEnter(dir: 1 | -1) {
  if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  viewSlideDir.value = dir
  viewEnterClass.value = ''
  if (viewEnterTimer !== null) window.clearTimeout(viewEnterTimer)
  const el = panelContent.value
  if (el) {
    el.classList.remove('view-enter-next', 'view-enter-prev')
    void el.offsetWidth
    const cls = dir > 0 ? 'view-enter-next' : 'view-enter-prev'
    viewEnterClass.value = cls
    el.classList.add(cls)
    viewEnterTimer = window.setTimeout(() => {
      el.classList.remove('view-enter-next', 'view-enter-prev')
      viewEnterClass.value = ''
      viewEnterTimer = null
    }, 240)
  }
}

function commitNavigation(nextView: PanelViewKey) {
  const prevView = currentView.value
  if (prevView === nextView) return
  clearDocumentSelection()
  const prevChild = panelContent.value?.firstElementChild as HTMLElement | null
  if (prevChild) viewScrollMemory.set(prevView, prevChild.scrollTop)

  if (nextView === 'todo' || nextView === 'memos') {
    lastWorkspaceTab.value = nextView
  }
  if (nextView === 'tasks' || nextView === 'todo' || nextView === 'memos' || nextView === 'notifications' || nextView === 'stats') {
    lastPrimaryView.value = nextView
  }

  const isDetailDrill = nextView === 'taskDetail' || prevView === 'taskDetail'
  const isWorkspaceSwap = (prevView === 'todo' && nextView === 'memos') || (prevView === 'memos' && nextView === 'todo')
  const dir: 1 | -1 = isDetailDrill
    ? (nextView === 'taskDetail' ? 1 : -1)
    : isWorkspaceSwap
      ? (nextView === 'memos' ? 1 : -1)
      : ((viewOrder[nextView] ?? 0) >= (viewOrder[prevView] ?? 0) ? 1 : -1)
  if (!isDetailDrill && !isWorkspaceSwap && nextView !== 'radio' && nextView !== 'settings' && nextView !== 'clipboard') {
    triggerNavGlide(dir)
  }
  currentView.value = nextView

  void nextTick(() => {
    const nextChild = panelContent.value?.firstElementChild as HTMLElement | null
    if (nextChild) nextChild.scrollTop = viewScrollMemory.get(nextView) ?? 0
    triggerViewEnter(dir)
  })
}

async function navigateTo(nextView: PanelViewKey) {
  if (currentView.value === nextView) return
  const seq = ++navSeq
  if (!loadedViews.has(nextView)) {
    const loader = viewPreloaders[nextView as AsyncPanelViewKey]
    if (loader) {
      try {
        await loader()
      } catch {
        // chunk 加载异常时仍回退尝试切换，由 Vue 异步组件兜底
      }
      if (seq !== navSeq) return
    }
  }
  commitNavigation(nextView)
}

function navigateNav(key: (typeof navItems)[number]['key']) {
  if (key === 'workspace') {
    navigateTo(lastWorkspaceTab.value)
    return
  }
  navigateTo(key)
}

function toggleUtilityView(view: 'radio' | 'settings' | 'clipboard') {
  if (currentView.value === view) {
    navigateTo(lastPrimaryView.value)
  } else {
    navigateTo(view)
  }
}

function openStatsRecords() {
  statsSection.value = 'stats'
  navigateTo('stats')
}

function openStatsCounters() {
  statsSection.value = 'counters'
  navigateTo('stats')
}

function openCompanionPanel() {
  statsSection.value = 'companions'
  navigateTo('stats')
}

function focusNotificationDestination() {
  if (!notificationRouteFocus) return
  const destination = notificationRouteFocus === '.panel-body'
    ? panelContent.value : panelContent.value?.querySelector<HTMLElement>(notificationRouteFocus)
  if (!destination) return
  destination.focus()
  notificationRouteFocus = undefined
}

function openNotificationDestination(view: 'tasks' | 'taskDetail' | 'todo', taskId?: string) {
  if (taskId) taskIdForDetail.value = taskId
  notificationRouteFocus = view === 'tasks' ? '.focus-hero' : view === 'taskDetail' ? '.detail-page' : '.panel-body'
  void navigateTo(view).then(() => nextTick(focusNotificationDestination))
}

const taskIdForDetail = ref<string>('')
const todoInitialTab = ref<string | undefined>(undefined)
const todoSearchQuery = ref('')
const memoSearchQuery = ref('')
const clipboardSearchQuery = ref('')
const clipboardInitialTab = ref<'text' | 'images' | 'files'>('text')
const todoActiveTabLabel = ref('')
const cachedPanelViews = ['TaskArea', 'TodoPage', 'SettingsPage', 'MemoPage', 'StatsPage', 'RadioPage', 'NotificationsPage', 'ClipboardPage']

watch(currentView, (v) => {
  if (v !== 'todo' && v !== 'taskDetail') {
    todoSearchQuery.value = ''
  }
  if (v !== 'memos') {
    memoSearchQuery.value = ''
  }
  if (v !== 'clipboard') {
    clipboardSearchQuery.value = ''
  }
})

interface NavIconSpec {
  fill?: string
  paths: string[]
  rects?: Array<{ x: number; y: number; w: number; h: number; rx?: number }>
}

const navItems: ReadonlyArray<{
  key: 'tasks' | 'workspace' | 'notifications' | 'stats'
  label: string
  title: string
  isBrand: boolean
  icon: NavIconSpec
}> = [
  {
    key: 'tasks',
    label: '首页',
    title: 'FlowIsle',
    isBrand: true,
    icon: {
      fill: 'M4.75 9.25L10 4.25l5.25 5v6.75h-3.5v-4.25h-3.5V16h-3.5z',
      paths: [
        'M3 10L10 3.75L17 10',
        'M4.75 9.25V16.25H15.25V9.25',
        'M8.25 16.25V11.75H11.75V16.25',
      ],
    },
  },
  {
    key: 'workspace',
    label: '清单',
    title: '清单与备忘',
    isBrand: false,
    icon: {
      fill: 'M5.75 3.25h8.5a2.5 2.5 0 0 1 2.5 2.5v8.5a2.5 2.5 0 0 1-2.5 2.5h-8.5a2.5 2.5 0 0 1-2.5-2.5v-8.5a2.5 2.5 0 0 1 2.5-2.5z',
      paths: ['M6.75 10.25L9 12.5L13.75 7.5'],
      rects: [{ x: 3.25, y: 3.25, w: 13.5, h: 13.5, rx: 2.5 }],
    },
  },
  {
    key: 'notifications',
    label: '消息',
    title: '消息中心',
    isBrand: false,
    icon: {
      fill: 'M10 3.75a4.25 4.25 0 0 0-4.25 4.25v3.25L4.25 13.75h11.5l-1.5-2.5V8A4.25 4.25 0 0 0 10 3.75z',
      paths: [
        'M10 3.75a4.25 4.25 0 0 0-4.25 4.25v3.25L4.25 13.75h11.5l-1.5-2.5V8A4.25 4.25 0 0 0 10 3.75z',
        'M8.25 16.5h3.5',
        'M10 2.25v1.5',
      ],
    },
  },
  {
    key: 'stats',
    label: '足迹',
    title: '足迹与伙伴',
    isBrand: false,
    icon: {
      fill: 'M4.25 10.5h2.5v5.75h-2.5zM8.75 4.75h2.5v11.5h-2.5zM13.25 7.75h2.5v8.5h-2.5z',
      paths: ['M2.75 16.5H17.25'],
      rects: [
        { x: 4.25, y: 10.5, w: 2.5, h: 6, rx: 0.6 },
        { x: 8.75, y: 4.75, w: 2.5, h: 11.75, rx: 0.6 },
        { x: 13.25, y: 7.75, w: 2.5, h: 8.75, rx: 0.6 },
      ],
    },
  },
]

const utilityTitleMeta: Record<'radio' | 'settings' | 'clipboard' | 'todo' | 'memos' | 'taskDetail', { title: string; isBrand?: boolean; icon: NavIconSpec }> = {
  todo: {
    title: '待办',
    icon: {
      fill: 'M5.75 3.25h8.5a2.5 2.5 0 0 1 2.5 2.5v8.5a2.5 2.5 0 0 1-2.5 2.5h-8.5a2.5 2.5 0 0 1-2.5-2.5v-8.5a2.5 2.5 0 0 1 2.5-2.5z',
      paths: ['M6.75 10.25L9 12.5L13.75 7.5'],
      rects: [{ x: 3.25, y: 3.25, w: 13.5, h: 13.5, rx: 2.5 }],
    },
  },
  taskDetail: {
    title: '任务详情',
    icon: {
      fill: 'M5.75 3.25h8.5a2.5 2.5 0 0 1 2.5 2.5v8.5a2.5 2.5 0 0 1-2.5 2.5h-8.5a2.5 2.5 0 0 1-2.5-2.5v-8.5a2.5 2.5 0 0 1 2.5-2.5z',
      paths: ['M6.75 10.25L9 12.5L13.75 7.5'],
      rects: [{ x: 3.25, y: 3.25, w: 13.5, h: 13.5, rx: 2.5 }],
    },
  },
  memos: {
    title: '备忘',
    icon: {
      fill: 'M4.5 3h7.25L15.5 6.75V17h-11z',
      paths: [
        'M4.5 3h7.25L15.5 6.75V17h-11V3z',
        'M11.5 3v4h4',
        'M7.25 10.25h5.5',
        'M7.25 13.25h3.75',
      ],
    },
  },
  clipboard: {
    title: '剪贴板',
    icon: {
      fill: 'M4.5 4.25h11V17h-11z',
      paths: [
        'M7.25 2.75h5.5v2.75h-5.5z',
        'M7.25 4.25H4.5V17h11V4.25h-2.75',
        'M7.25 9.25h5.5',
        'M7.25 12.5h3.75',
      ],
    },
  },
  radio: {
    title: '专注电台',
    icon: {
      paths: [
        'M7.75 14V5l8.25-1.5v8.75',
        'M4.5 14a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
        'M12.5 12.25a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
      ],
    },
  },
  settings: {
    title: '设置',
    icon: {
      fill: 'M10 6.75a3.25 3.25 0 1 0 0 6.5a3.25 3.25 0 1 0 0-6.5z',
      paths: [
        'M10 6.75a3.25 3.25 0 1 0 0 6.5a3.25 3.25 0 1 0 0-6.5z',
        'M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4',
      ],
    },
  },
}

const currentTitleMeta = computed(() => {
  const v = currentView.value
  if (v in utilityTitleMeta) {
    return utilityTitleMeta[v as keyof typeof utilityTitleMeta]
  }
  return navItems.find(item => item.key === v) ?? navItems[0]
})
const isClosing = ref(false)
const panelRootRef = ref<HTMLElement | null>(null)
const panelAnimState = ref<'hidden' | 'steady' | 'opening-ready' | 'opening' | 'closing'>('hidden')
// 刚上屏时给当前玻璃底色加一层很轻的同色叠加。
const panelSettling = ref(false)
let settleTimer: number | null = null

let unlistenTransition: (() => void) | null = null
let unlistenOpenNotifications: (() => void) | null = null
let unlistenOpenTask: (() => void) | null = null
let unlistenOpenClipboard: (() => void) | null = null
let unlistenOpenRadio: (() => void) | null = null
let unlistenTelemetryReq: (() => void) | null = null
let uninstallPixelSpark: (() => void) | null = null
let closeFallbackTimer: number | null = null

function clearCloseFallback() {
  if (closeFallbackTimer) {
    window.clearTimeout(closeFallbackTimer)
    closeFallbackTimer = null
  }
}

function scheduleCloseFallback() {
  clearCloseFallback()
  closeFallbackTimer = window.setTimeout(() => {
    void finishCloseAnimation()
  }, PANEL_CLOSE_DURATION + CLOSE_FALLBACK_BUFFER)
}

async function finishCloseAnimation() {
  clearCloseFallback()
  clearDocumentSelection()
  panelAnimState.value = 'hidden'
  isClosing.value = false
  // 等透明度真正提交两帧再隐藏窗口：否则 DWM 会保留最后一帧（页头）几帧，看起来像残留+闪烁
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  })
  await new Promise<void>((resolve) => setTimeout(resolve, 40))
  await invoke('hide_panel')
}

function clampVal(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v))
}

function applyTransitionVars(metrics: PanelTransitionMetrics) {
  const root = panelRootRef.value
  if (!root) return
  const panelW = Math.max(1, metrics.panel_width)
  const panelH = Math.max(1, metrics.panel_height)
  const islandCenterX = metrics.island_x + metrics.island_width / 2
  const panelCenterX = metrics.panel_x + panelW / 2
  const rawDx = islandCenterX - panelCenterX
  const fromX = clampVal(rawDx * 0.48, -140, 140)
  const scaleX = clampVal(Math.max(0.76, metrics.island_width / panelW), 0.76, 0.9)
  const scaleY = clampVal(Math.max(0.62, (metrics.island_height / panelH) * 5.2), 0.62, 0.78)
  root.style.setProperty('--panel-from-x', `${fromX.toFixed(2)}px`)
  root.style.setProperty('--panel-from-y', '-34px')
  root.style.setProperty('--panel-from-sx', scaleX.toFixed(4))
  root.style.setProperty('--panel-from-sy', scaleY.toFixed(4))
}

async function prepareTransitionVars() {
  try {
    const metrics = await invoke<PanelTransitionMetrics | null>('get_panel_transition_metrics')
    if (metrics) applyTransitionVars(metrics)
  } catch {
    // ignore outside Tauri runtime
  }
}

function runOpenAnimation() {
  if (panelAnimState.value === 'opening' || panelAnimState.value === 'opening-ready') return
  clearCloseFallback()
  panelAnimState.value = 'opening-ready'
  requestAnimationFrame(() => {
    panelAnimState.value = 'opening'
  })
}

async function runCloseAnimation() {
  if (panelAnimState.value === 'closing') return
  clearDocumentSelection()
  clearRadioError()
  scheduleCloseFallback()
  panelAnimState.value = 'closing'
}

type WindowTransitionPayload =
  | string
  | { phase?: string; metrics?: PanelTransitionMetrics | null }

async function onWindowTransition(rawPayload: WindowTransitionPayload) {
  const phase = typeof rawPayload === 'string' ? rawPayload : String(rawPayload?.phase ?? '')
  const inlineMetrics = typeof rawPayload === 'object' && rawPayload ? rawPayload.metrics ?? null : null

  if (phase === 'open') {
    const generation = ++panelTransitionGeneration
    panelLive.value = false
    isClosing.value = false
    panelAnimState.value = 'hidden'
    if (inlineMetrics) {
      applyTransitionVars(inlineMetrics)
    } else {
      await prepareTransitionVars()
    }
    if (generation !== panelTransitionGeneration) return
    void invoke('emit_island_panel_motion', { phase: 'open' })
    const captureBackdrop = !IS_MACOS && settings.value.glassRefraction !== false && settings.value.panelOpacity < 0.995
    if (captureBackdrop && inlineMetrics) {
      // 在面板移回屏幕前取首帧，旧版 Windows 也能得到干净的打开快照。
      await backdropRef.value?.refreshCapture(
        {
          x: inlineMetrics.panel_x,
          y: inlineMetrics.panel_y,
          width: inlineMetrics.panel_width,
          height: inlineMetrics.panel_height,
        },
        { force: true, maxDim: 260 },
      )
    }
    if (generation !== panelTransitionGeneration) return
    try {
      await invoke('position_panel_under_island')
    } catch {
      // 命令不可用时忽略
    }
    if (generation !== panelTransitionGeneration) return
    panelLive.value = true
    if (captureBackdrop && !inlineMetrics) {
      void backdropRef.value?.refreshCapture(undefined, { force: true, maxDim: 260 })
    }
    pulsePanelGlass(460)
    runOpenAnimation()
    return
  }

  if (phase === 'close') {
    const generation = ++panelTransitionGeneration
    panelLive.value = false
    if (inlineMetrics) {
      applyTransitionVars(inlineMetrics)
    } else {
      await prepareTransitionVars()
    }
    if (generation !== panelTransitionGeneration) return
    void invoke('emit_island_panel_motion', { phase: 'close' })
    await runCloseAnimation()
  }
}

async function onPanelAnimationEnd(event: AnimationEvent) {
  if (event.target !== panelRootRef.value) return

  // Vue scoped 样式会给 keyframes 加哈希后缀（panel-open-xxxx），必须用前缀匹配，
  // 否则 animationend 永远不命中：面板会一直停在 motion-opening，关闭也只能等兜底定时器（多出 160ms 残留窗口）
  const animName = event.animationName
  if (animName.startsWith('panel-open') && panelAnimState.value === 'opening') {
    panelAnimState.value = 'steady'
    // 不要在这里再 move 窗口：打开动画结束后再移动窗口，DWM 会在旧位置留下半透明残影，
    // 看起来就是“面板背后还有一块旧 UI”。窗口在打开前已经定位到最终位置。
    if (!IS_MACOS) {
      try {
        await getCurrentWindow().setFocus()
      } catch {
        // ignore focus errors during animation completion
      }
    }
    return
  }

  if (animName.startsWith('panel-close') && panelAnimState.value === 'closing') {
    void finishCloseAnimation()
  }
}

function onPanelKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented) return
  if (showOnboarding.value) return
  if (event.key !== 'Escape' || event.repeat) return
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
  const target = event.target as HTMLElement | null
  if (
    target &&
    (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
  ) {
    event.preventDefault()
    target.blur()
    return
  }
  if (isClosing.value || panelAnimState.value === 'closing' || panelAnimState.value === 'hidden') return
  event.preventDefault()
  void closeWindow()
}

onMounted(async () => {
  startBridge()
  schedulePrewarmViews()
  window.addEventListener('keydown', onPanelKeydown)
  if (!('__TAURI_INTERNALS__' in window)) {
    panelAnimState.value = 'steady'
    return
  }
  unlistenOpenNotifications = await listen<{ recordId?: string; openSource?: boolean; destination?: 'timer'; focusMissed?: boolean }>('open-notifications', ({ payload }) => {
    notificationFocusRequest.value = {
      recordId: payload?.recordId,
      openSource: payload?.openSource,
      destination: payload?.destination,
      focusMissed: payload?.focusMissed,
    }
    navigateTo('notifications')
  })
  unlistenOpenTask = await listen<{ taskId?: string }>('open-task', ({ payload }) => {
    const taskId = (payload?.taskId ?? '').trim()
    if (taskId && tasks.value.some(task => task.id === taskId)) {
      openNotificationDestination('taskDetail', taskId)
    } else {
      openNotificationDestination('todo')
    }
  })
  unlistenOpenClipboard = await listen<{ tab?: 'text' | 'images' | 'files' }>('open-clipboard', ({ payload }) => {
    clipboardInitialTab.value = payload?.tab === 'images' ? 'images' : payload?.tab === 'files' ? 'files' : 'text'
    navigateTo('clipboard')
  })
  unlistenOpenRadio = await listen('open-radio', () => {
    navigateTo('radio')
  })
  await invoke('set_click_through', { ignore: false }).catch(() => {})

  const win = getCurrentWebviewWindow()
  try {
    await win.setBackgroundColor([0, 0, 0, 0])
  } catch {
    // ignore if not supported or denied
  }

  unlistenTransition = await listen<WindowTransitionPayload>('panel-window-transition', event => {
    void onWindowTransition(event.payload ?? '')
  })

  unlistenTelemetryReq = await listen('island-telemetry-request', () => {
    emitIslandTelemetry()
  })
  emitIslandTelemetry()

  if (panelRootRef.value) {
    uninstallPixelSpark = installGlobalPixelSpark(panelRootRef.value)
  }
})

onUnmounted(() => {
  panelTransitionGeneration++
  window.removeEventListener('keydown', onPanelKeydown)
  clearCloseFallback()
  prewarmCancelled = true
  if (prewarmTimer !== null) window.clearTimeout(prewarmTimer)
  if (navGlideTimer !== null) window.clearTimeout(navGlideTimer)
  if (viewEnterTimer !== null) window.clearTimeout(viewEnterTimer)
  if (uninstallPixelSpark) uninstallPixelSpark()
  if (unlistenTransition) unlistenTransition()
  if (unlistenOpenNotifications) unlistenOpenNotifications()
  if (unlistenOpenTask) unlistenOpenTask()
  if (unlistenOpenClipboard) unlistenOpenClipboard()
  if (unlistenOpenRadio) unlistenOpenRadio()
  if (unlistenTelemetryReq) unlistenTelemetryReq()
})

async function closeWindow() {
  if (isClosing.value || panelAnimState.value === 'closing') return
  isClosing.value = true
  panelTransitionGeneration++
  panelLive.value = false
  await invoke('animate_panel_close')
}
</script>

<template>
  <div
    ref="panelRootRef"
    class="panel-root"
    :class="{
      'motion-hidden': panelAnimState === 'hidden',
      'motion-opening-ready': panelAnimState === 'opening-ready',
      'motion-opening': panelAnimState === 'opening',
      'motion-closing': panelAnimState === 'closing',
      'panel-settling': panelSettling,
      'glass-bright': settings.panelGlass === 'bright',
      'glass-frost': settings.panelGlass === 'frost',
      'glass-acrylic': settings.panelGlass === 'acrylic'
    }"
    @animationend="onPanelAnimationEnd"
  >
    <div class="panel-card">
      <LiquidGlassBackdrop
        ref="backdropRef"
        :glass-mode="settings.panelGlass"
        :color-mode="resolvedColorMode"
        :opacity="settings.panelOpacity"
        :refraction-enabled="!IS_MACOS && settings.glassRefraction !== false"
        :live="panelLive"
        :tint-hex="shellTintHex"
        :accent-hex="shellAccentHex"
      />
      <div class="panel-tint" />
      <div class="panel-sheen" />
      <div class="panel-vignette" />
      <div class="panel-inner">
      <PanelTitleBar
        :title="currentTitleMeta.title"
        :is-brand="Boolean('isBrand' in currentTitleMeta && currentTitleMeta.isBrand)"
        :icon="currentTitleMeta.icon"
        :show-search="currentView === 'todo' || currentView === 'memos' || currentView === 'clipboard'"
        :show-clipboard="settings.enabledModules?.clipboard !== false"
        :show-radio="settings.enabledModules?.radio !== false"
        :search-query="currentView === 'memos' ? memoSearchQuery : currentView === 'clipboard' ? clipboardSearchQuery : todoSearchQuery"
        :search-placeholder="currentView === 'memos' ? '搜索备忘录...' : currentView === 'clipboard' ? '搜索剪贴板...' : (todoActiveTabLabel ? `搜索「${todoActiveTabLabel}」...` : '搜索当前分类...')"
        :clipboard-active="currentView === 'clipboard'"
        :radio-active="currentView === 'radio'"
        :settings-active="currentView === 'settings'"
        @update:search-query="currentView === 'memos' ? (memoSearchQuery = $event) : currentView === 'clipboard' ? (clipboardSearchQuery = $event) : (todoSearchQuery = $event)"
        @open-companion="openCompanionPanel"
        @open-clipboard="toggleUtilityView('clipboard')"
        @open-radio="toggleUtilityView('radio')"
        @open-settings="toggleUtilityView('settings')"
        @close="closeWindow"
      />
      <div v-if="isWorkspaceView" class="workspace-subbar" role="tablist" aria-label="清单视图切换">
        <div class="workspace-seg" :style="{ '--seg-index': currentView === 'memos' ? 1 : 0 }">
          <span class="workspace-seg-thumb" aria-hidden="true" />
          <button
            type="button"
            role="tab"
            class="workspace-seg-btn"
            :class="{ active: currentView === 'todo' }"
            :aria-selected="currentView === 'todo'"
            @click="navigateTo('todo')"
          >
            <span>待办</span>
            <span v-if="pendingTodoCount > 0" class="seg-count">{{ pendingTodoCount }}</span>
          </button>
          <button
            type="button"
            role="tab"
            class="workspace-seg-btn"
            :class="{ active: currentView === 'memos' }"
            :aria-selected="currentView === 'memos'"
            @click="navigateTo('memos')"
          >
            <span>备忘</span>
            <span v-if="totalMemoCount > 0" class="seg-count">{{ totalMemoCount }}</span>
          </button>
        </div>
      </div>
      <div ref="panelContent" class="panel-body" tabindex="-1">
        <KeepAlive :include="cachedPanelViews" :max="8">
          <TaskArea
            v-if="currentView === 'tasks'"
            key="tasks"
            category="today"
            @close="closeWindow"
            @open-companion="openCompanionPanel"
            @open-todo="navigateTo('todo')"
            @open-memos="navigateTo('memos')"
            @open-notifications="navigateTo('notifications')"
            @open-clipboard="navigateTo('clipboard')"
            @open-counters="openStatsCounters"
            @open-radio="navigateTo('radio')"
            @open-stats="openStatsRecords"
          />
          <TodoPage v-else-if="currentView === 'todo'" key="todo" :initial-tab="todoInitialTab" :search-query="todoSearchQuery" @view-detail="taskId => { taskIdForDetail = taskId; navigateTo('taskDetail') }" @tab-change="tab => { todoInitialTab = tab }" @active-tab-label="todoActiveTabLabel = $event" />
          <TaskDetailPage v-else-if="currentView === 'taskDetail'" key="taskDetail" :task-id="taskIdForDetail" @back="navigateTo('todo')" />
          <SettingsPage v-else-if="currentView === 'settings'" key="settings" @back="navigateTo(lastPrimaryView)" @open-onboarding="showOnboarding = true" />
          <MemoPage v-else-if="currentView === 'memos'" key="memos" :search-query="memoSearchQuery" @back="navigateTo('tasks')" />
          <StatsPage v-else-if="currentView === 'stats'" key="stats" @back="navigateTo('tasks')" />
          <RadioPage v-else-if="currentView === 'radio'" key="radio" @back="navigateTo(lastPrimaryView)" />
          <ClipboardPage v-else-if="currentView === 'clipboard'" key="clipboard" :initial-tab="clipboardInitialTab" :search-query="clipboardSearchQuery" @back="navigateTo(lastPrimaryView)" />
          <NotificationsPage
            v-else-if="currentView === 'notifications'"
            key="notifications"
            :focus-request="panelAnimState === 'steady' ? notificationFocusRequest : undefined"
            @back="navigateTo('tasks')"
            @open-task="taskId => openNotificationDestination('taskDetail', taskId)"
            @open-home="openNotificationDestination('tasks')"
            @open-todo="openNotificationDestination('todo')"
          />
        </KeepAlive>
      </div>
      <nav class="panel-nav" aria-label="主导航">
        <div
          class="panel-nav-track"
          :style="{
            '--nav-index': activeNavIndex,
            '--nav-count': visibleNavItems.length,
            '--nav-dir': navSlideDir,
          }"
        >
          <span
            class="nav-pixel-slider"
            :class="{ 'is-gliding': navGliding, 'is-utility': isUtilityView }"
            aria-hidden="true"
          />
          <button
            v-for="item in visibleNavItems"
            :key="item.key"
            class="nav-btn"
            :class="{ active: !isUtilityView && activeNavKey === item.key }"
            @click="navigateNav(item.key)"
          >
            <span class="nav-icon" aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">
                <path v-if="item.icon.fill" :d="item.icon.fill" fill="currentColor" fill-opacity="0.13" stroke="none" />
                <rect
                  v-for="(r, ri) in item.icon.rects"
                  :key="`${item.key}-rect-${ri}`"
                  :x="r.x"
                  :y="r.y"
                  :width="r.w"
                  :height="r.h"
                  :rx="r.rx ?? 0"
                />
                <path
                  v-for="(path, pathIndex) in item.icon.paths"
                  :key="`${item.key}-icon-${pathIndex}`"
                  :d="path"
                />
              </svg>
              <span
                v-if="item.key === 'notifications' && unreadCount > 0 && (settings.unreadBadgeMode ?? 'off') === 'count'"
                class="nav-badge"
              >
                {{ unreadCount > 99 ? '99+' : unreadCount }}
              </span>
              <span
                v-else-if="item.key === 'notifications' && unreadCount > 0 && settings.unreadBadgeMode === 'dot'"
                class="nav-badge-dot"
                aria-hidden="true"
              />
            </span>
            <span class="nav-label">{{ item.label }}</span>
          </button>
        </div>
      </nav>
      <Transition name="ob-fade">
        <OnboardingGuide v-if="showOnboarding" @complete="onOnboardingComplete" />
      </Transition>
      </div>
    </div>
  </div>
</template>

<style scoped>
.panel-root {
  position: relative;
  width: 100vw;
  height: 100vh;
  padding: 0;
  background: transparent;
  border: 0;
  border-radius: 22px;
  box-shadow: none;
  overflow: clip;
  color: var(--panel-text);
  font-family: var(--font-ui);
  transform-origin: 50% 0;
  --panel-from-x: 0px;
  --panel-from-y: -34px;
  --panel-from-sx: 0.80;
  --panel-from-sy: 0.66;
  isolation: isolate;
}

.panel-card {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  background: var(--panel-ambient-bg), var(--panel-shell-bg);
  border: 1px solid var(--panel-shell-border);
  border-radius: 22px;
  box-shadow: var(--panel-shell-edge);
  /* 防止 focus/scrollIntoView 滚动外壳并导致整页位移。 */
  overflow: clip;
  contain: layout style;
}

/* 135° 方向性光学边光环（借鉴布白 LiquidMorph 边光角度 + 边缘映色，零外溢） */
.panel-card::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  padding: 1.25px;
  background: var(--glass-rim-gradient);
  opacity: var(--glass-rim-opacity, 0.78);
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  mask-composite: exclude;
  pointer-events: none;
  z-index: 6;
}

.panel-tint,
.panel-sheen,
.panel-vignette {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
}

.panel-tint {
  background: var(--panel-shell-bg);
  opacity: 0;
  transition: opacity 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.panel-settling .panel-tint {
  opacity: 0.08;
  transition: opacity 90ms ease-out;
}

.panel-sheen {
  background:
    var(--panel-mode-sheen, none),
    var(--panel-sheen-bg);
  opacity: var(--panel-sheen-opacity, 0.9);
  transition: opacity 220ms ease;
}

.panel-sheen::before {
  content: '';
  position: absolute;
  inset: -20% -35%;
  background: linear-gradient(
    108deg,
    transparent 32%,
    color-mix(in srgb, #fff 36%, transparent) 48%,
    color-mix(in srgb, var(--v2-glow) 34%, transparent) 54%,
    transparent 68%
  );
  opacity: 0;
  transform: translate3d(-40%, 0, 0);
  pointer-events: none;
}

.motion-opening .panel-sheen::before,
.panel-settling .panel-sheen::before {
  animation: liquid-sheen-sweep 480ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

@keyframes liquid-sheen-sweep {
  0% {
    opacity: 0;
    transform: translate3d(-38%, -6%, 0);
  }
  42% {
    opacity: 0.55;
  }
  100% {
    opacity: 0;
    transform: translate3d(38%, 6%, 0);
  }
}

/* 静态缓存 SVG 方向光照磨砂肌理（借鉴 obsidian-still feDiffuseLighting，缩放动画期 0 GPU 滤波开销） */
.panel-sheen::after {
  content: '';
  position: absolute;
  inset: 0;
  background-image: var(--glass-frost-texture);
  background-size: var(--panel-grain-size, 120px) var(--panel-grain-size, 120px);
  opacity: calc(var(--panel-grain, 0) * 1.45);
  mix-blend-mode: overlay;
  pointer-events: none;
}

.panel-vignette {
  background: var(--panel-vignette-bg);
}

/* 清透琉璃：通透光学琉璃 + 斜角轻折光 + 晶莹内边，无颗粒噪点 */
.glass-bright {
  --panel-mode-sheen:
    linear-gradient(148deg, rgba(255, 255, 255, 0.28) 0%, rgba(255, 255, 255, 0.08) 18%, rgba(255, 255, 255, 0) 42%),
    linear-gradient(180deg, rgba(255, 255, 255, 0.24) 0%, rgba(255, 255, 255, 0) 12%);
  --panel-sheen-opacity: 1;
  --panel-grain: 0;
}

.glass-bright .panel-card {
  border-color: var(--panel-shell-border);
  box-shadow: var(--panel-shell-edge);
}

.glass-bright .panel-vignette {
  opacity: 0;
}

/* 微雾凝霜：柔和穹顶漫反射 + 极细丝绒雾砂，温润通透不刺眼 */
.glass-frost {
  --panel-mode-sheen:
    radial-gradient(125% 48% at 50% -14%, rgba(255, 255, 255, 0.14), transparent 66%),
    radial-gradient(85% 40% at 88% 4%, var(--v2-glow), transparent 62%);
  --panel-sheen-opacity: 1;
  --panel-grain: 0.042;
  --panel-grain-size: 92px;
}

.glass-frost .panel-card {
  border-color: var(--panel-shell-border);
  box-shadow: var(--panel-shell-edge);
}

.glass-frost .panel-vignette {
  background: none;
}

/* 静谧哑光：高不透明素瓷/矿石哑面，零眩光高光，文字密集桌面最沉稳 */
.glass-acrylic {
  --panel-mode-sheen:
    linear-gradient(180deg, rgba(255, 255, 255, 0.045) 0%, rgba(255, 255, 255, 0) 10%);
  --panel-sheen-opacity: 1;
  --panel-grain: 0.024;
  --panel-grain-size: 68px;
}

.glass-acrylic .panel-card {
  border-color: var(--panel-shell-border);
  box-shadow: var(--panel-shell-edge);
}

.glass-acrylic .panel-vignette {
  background: none;
}

.panel-inner {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  z-index: 3;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: clip;
}

.ob-fade-enter-active {
  transition: opacity 220ms cubic-bezier(0.22, 1, 0.36, 1), transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
}

.ob-fade-leave-active {
  transition: opacity 160ms ease, transform 160ms ease;
}

.ob-fade-enter-from,
.ob-fade-leave-to {
  opacity: 0;
  transform: scale(0.975);
}

.motion-opening {
  will-change: transform, opacity;
  animation: panel-open 400ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

.motion-hidden,
.motion-opening-ready {
  opacity: 0;
  transform: translate3d(var(--panel-from-x), var(--panel-from-y), 0) scale(var(--panel-from-sx), var(--panel-from-sy));
  pointer-events: none;
}

.motion-hidden {
  visibility: hidden;
}

.motion-closing {
  will-change: transform, opacity;
  animation: panel-close 235ms cubic-bezier(0.32, 0.04, 0.24, 1) both;
  pointer-events: none;
}

.motion-hidden .panel-inner > *,
.motion-opening-ready .panel-inner > * {
  opacity: 0;
}

.motion-opening .panel-inner > :first-child {
  animation: panel-child-in 280ms cubic-bezier(0.22, 1, 0.36, 1) 35ms both;
}

.motion-opening .panel-body {
  animation: panel-child-in 320ms cubic-bezier(0.22, 1, 0.36, 1) 65ms both;
}

.motion-opening .panel-nav {
  animation: panel-child-in 280ms cubic-bezier(0.22, 1, 0.36, 1) 100ms both;
}

.motion-closing .panel-inner {
  opacity: 0;
  transition: opacity 150ms ease;
}

/* v3.0.0 黄金基线：从灵动岛有机舒展弹出与收拢 */
@keyframes panel-open {
  0% {
    opacity: 0;
    border-radius: 28px;
    transform: translate3d(var(--panel-from-x), var(--panel-from-y), 0) scale(var(--panel-from-sx), var(--panel-from-sy));
  }

  66% {
    opacity: 1;
    border-radius: 21px;
    transform: translate3d(0, 1.5px, 0) scale(1.007, 1.009);
  }

  100% {
    opacity: 1;
    border-radius: 22px;
    transform: translate3d(0, 0, 0) scale(1, 1);
  }
}

@keyframes panel-close {
  0% {
    opacity: 1;
    border-radius: 22px;
    transform: translate3d(0, 0, 0) scale(1, 1);
  }

  100% {
    opacity: 0;
    border-radius: 26px;
    transform: translate3d(calc(var(--panel-from-x) * 0.24), -16px, 0) scale(0.93, 0.89);
  }
}

@keyframes panel-child-in {
  0% {
    opacity: 0;
    transform: translate3d(0, 8px, 0);
  }

  100% {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}

.panel-body {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  overflow: clip;
  background: transparent;
}

.panel-body > * {
  flex: 1 1 0;
  min-height: 0;
  width: 100%;
}

/* 主页面与底栏滑块同频轻盈滑入（chunk 就绪后触发，8px 位移 + 0.25→1 淡入 + 220ms 缓动，零抽搐） */
.panel-body.view-enter-next {
  animation: view-enter-next 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

.panel-body.view-enter-prev {
  animation: view-enter-prev 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

@keyframes view-enter-next {
  from {
    opacity: 0.25;
    transform: translate3d(8px, 0, 0);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}

@keyframes view-enter-prev {
  from {
    opacity: 0.25;
    transform: translate3d(-8px, 0, 0);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}

.workspace-subbar {
  padding: 6px 12px 2px;
  flex-shrink: 0;
  animation: subbar-fade-in 160ms ease-out both;
}

@keyframes subbar-fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.workspace-seg {
  position: relative;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  padding: 2px;
  border-radius: 10px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
}

.workspace-seg-thumb {
  position: absolute;
  top: 2px;
  bottom: 2px;
  left: 2px;
  width: calc((100% - 4px) / 2);
  border-radius: 8px;
  background: var(--v2-surface);
  border: 1px solid color-mix(in srgb, var(--v2-accent) 22%, var(--v2-line));
  box-shadow: var(--floating-pill-shadow);
  transform: translate3d(calc(var(--seg-index, 0) * 100%), 0, 0);
  transition: transform 220ms cubic-bezier(0.22, 1.06, 0.36, 1);
  pointer-events: none;
  z-index: 0;
}

.workspace-seg-btn {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 26px;
  border: 0;
  background: transparent;
  color: var(--v2-secondary);
  font-family: inherit;
  font-size: 12px;
  font-weight: 550;
  cursor: pointer;
  border-radius: 7px;
  transition: color 150ms ease;
}

.workspace-seg-btn:hover {
  color: var(--v2-ink);
}

.workspace-seg-btn.active {
  color: var(--v2-accent);
  font-weight: 650;
}

.seg-count {
  padding: 0 5px;
  min-width: 16px;
  height: 15px;
  border-radius: 5px;
  background: var(--ui-well);
  color: var(--v2-secondary);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 15px;
  font-variant-numeric: tabular-nums;
}

.workspace-seg-btn.active .seg-count {
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
}

.panel-nav {
  position: relative;
  z-index: 7;
  display: flex;
  align-items: center;
  margin: 4px 10px 9px;
  padding: 3px;
  border: 1px solid var(--glass-nav-border, var(--v2-line));
  border-radius: 15px;
  background: var(--glass-nav-bg, var(--v2-surface));
  box-shadow: var(--glass-nav-shadow, var(--floating-pill-shadow));
  flex-shrink: 0;
}

.panel-nav-track {
  position: relative;
  display: grid;
  grid-template-columns: repeat(var(--nav-count, 4), minmax(0, 1fr));
  align-items: center;
  width: 100%;
  padding: 0;
  border-radius: 12px;
  background: transparent;
  border: none;
  box-shadow: none;
}

.nav-pixel-slider {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: calc(100% / var(--nav-count, 4));
  border-radius: 11px;
  background: color-mix(in srgb, var(--v2-accent) 11%, var(--v2-surface));
  border: 1px solid color-mix(in srgb, var(--v2-accent) 26%, var(--v2-line));
  box-shadow: var(--floating-pill-shadow);
  transform: translate3d(calc(var(--nav-index, 0) * 100%), 0, 0);
  transition:
    transform 240ms var(--spring-snappy, cubic-bezier(0.22, 1.12, 0.36, 1)),
    opacity 180ms ease,
    box-shadow 180ms ease;
  pointer-events: none;
  z-index: 0;
}

.nav-pixel-slider.is-utility {
  opacity: 0;
}

.nav-pixel-slider::before {
  content: '';
  position: absolute;
  top: 2px;
  left: 5px;
  width: 6px;
  height: 2px;
  background: var(--v2-specular);
  opacity: 0.85;
}

.nav-pixel-slider::after {
  content: '';
  position: absolute;
  bottom: 1.5px;
  left: 50%;
  width: 10px;
  height: 2px;
  border-radius: 1px;
  background: var(--v2-accent);
  transform: translateX(-50%);
}

.nav-pixel-slider.is-gliding {
  box-shadow:
    calc(var(--nav-dir, 1) * -4px) 0 0 color-mix(in srgb, var(--v2-accent) 20%, transparent),
    calc(var(--nav-dir, 1) * -8px) 0 0 color-mix(in srgb, var(--v2-accent) 9%, transparent),
    var(--floating-pill-shadow);
}

.nav-btn {
  position: relative;
  z-index: 1;
  display: inline-flex;
  min-width: 0;
  justify-content: center;
  align-items: center;
  gap: 4px;
  padding: 6px 3px 7px;
  background: transparent;
  border: none;
  outline: none;
  color: var(--v2-secondary);
  font-size: 12px;
  font-weight: 550;
  cursor: pointer;
  border-radius: 7px;
  transition: color 140ms ease;
  font-family: inherit;
  letter-spacing: 0.01em;
}

.nav-btn:hover {
  color: var(--v2-ink);
}

.nav-btn:active .nav-icon,
.nav-btn:active .nav-label {
  transform: translate3d(0, 1px, 0);
}

.nav-btn.active {
  color: var(--v2-accent);
  font-weight: 650;
}

.nav-btn.active .nav-icon {
  animation: nav-icon-snap 160ms steps(2, end) both;
}

@keyframes nav-icon-snap {
  0% {
    transform: translate3d(0, -2px, 0);
  }
  100% {
    transform: translate3d(0, 0, 0);
  }
}

.nav-icon {
  position: relative;
  width: 14px;
  height: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.nav-badge {
  position: absolute;
  top: -5px;
  right: -7px;
  min-width: 13px;
  height: 13px;
  padding: 0 3px;
  border-radius: 4px;
  background: var(--v2-accent);
  color: var(--v2-on-accent);
  font-size: 8.5px;
  font-weight: 700;
  line-height: 13px;
  text-align: center;
  font-variant-numeric: tabular-nums;
  box-shadow: 0 1px 3px var(--v2-shadow);
}

.nav-badge-dot {
  position: absolute;
  top: -1px;
  right: -2px;
  width: 5px;
  height: 5px;
  border-radius: 999px;
  background: var(--v2-accent);
  pointer-events: none;
}

.nav-icon svg {
  width: 14px;
  height: 14px;
  display: block;
}

.nav-label {
  line-height: 1;
  white-space: nowrap;
  font-size: 11px;
  letter-spacing: 0.01em;
}

@media (prefers-reduced-motion: reduce) {
  .panel-body.view-enter-next,
  .panel-body.view-enter-prev,
  .workspace-subbar {
    animation: none;
  }

  .nav-pixel-slider {
    transition: none;
  }

  .motion-opening {
    animation: panel-fade-in 120ms ease-out both;
  }

  .motion-closing {
    animation: panel-fade-out 120ms ease-in both;
  }

  @keyframes panel-fade-in {
    from {
      opacity: 0;
    }

    to {
      opacity: 1;
    }
  }

  @keyframes panel-fade-out {
    from {
      opacity: 1;
    }

    to {
      opacity: 0;
    }
  }
}
</style>
