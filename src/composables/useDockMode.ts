import { ref, computed, watch, watchEffect } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { useSettings } from './useSettings'
import { useIslandState } from './useIslandState'
import { useTimer } from './useTimer'

// Collapsed strip window height (logical px). The visible bar is thinner inside.
export const DOCK_STRIP_WINDOW_H = 12

const dockExpanded = ref(false)
const panelVisible = ref(false)
const islandHover = ref(false)
const peekHover = ref(false)
const dragNear = ref(false)
const fileDragActive = ref(false)
const islandInteractive = ref(false)
const rightClickNonce = ref(0)
const fullscreenActive = ref(false)
let pollTimer: ReturnType<typeof setInterval> | null = null
let expandTimer: ReturnType<typeof setTimeout> | null = null
let collapseTimer: ReturnType<typeof setTimeout> | null = null
let watchInstalled = false
let panelListenerInstalled = false

export function useDockMode() {
  const { settings } = useSettings()
  const { state, notificationVisible } = useIslandState()
  const timer = useTimer()

  const dockMode = computed(() => settings.value.islandDisplayMode === 'dock')
  const hiddenMode = computed(() => settings.value.islandDisplayMode === 'hidden')
  // 常驻模式同样需要输入轮询：舞台永远点击穿透，点击只能靠 Rust 判定
  const interactiveMode = computed(() => !hiddenMode.value)

  // 通知 / alert / 真实文件拖入 / 右键展开双栏实景微卡时展开；
  // 普通拖拽靠近 (dragNear) 仅静默开放拖放接收区，绝不提前视觉展开，杜绝刘海周围误触闪弹
  const forceExpanded = computed(
    () =>
      notificationVisible.value
      || state.value === 'alert'
      || (fileDragActive.value && !panelVisible.value)
      || (islandInteractive.value && !panelVisible.value)
  )

  const dockCollapsed = computed(
    () => dockMode.value && !dockExpanded.value && !forceExpanded.value
  )

  const stripProgress = computed(() => {
    if (state.value !== 'focus' && state.value !== 'break') return 0
    const v = timer.progress.value
    if (!Number.isFinite(v) || v <= 0) return 0
    return v >= 1 ? 1 : v
  })

  const stripColor = computed(() => {
    if (state.value === 'focus') return 'var(--focus-color)'
    if (state.value === 'break') return 'var(--break-color)'
    return 'var(--idle-color)'
  })

  let pollInFlight = false
  let lastClickThrough: boolean | null = null
  let lastIslandVisible: boolean | null = null
  let clickWakeListenerInstalled = false

  async function pollOnce() {
    if (pollInFlight) return
    if (!interactiveMode.value) {
      islandHover.value = false
      peekHover.value = false
      dragNear.value = false
      fullscreenActive.value = false
      if (dockExpanded.value) dockExpanded.value = false
      return
    }
    pollInFlight = true
    try {
      const input = await invoke<{
        over: boolean
        clicked: boolean
        right_clicked?: boolean
        over_peek: boolean
        drag_near?: boolean
        fullscreen?: boolean
      }>('poll_island_input', { pad: 2 })
      fullscreenActive.value = Boolean(input.fullscreen)
      if (settings.value.hideInFullscreen && fullscreenActive.value && !panelVisible.value) {
        islandHover.value = false
        peekHover.value = false
        dragNear.value = false
        if (dockExpanded.value) dockExpanded.value = false
        return
      }
      islandHover.value = input.over
      peekHover.value = input.over_peek
      dragNear.value = islandInteractive.value ? false : Boolean(input.drag_near)
      if ((input.over || input.clicked || input.right_clicked) && state.value === 'alert') {
        window.dispatchEvent(new MouseEvent('mousemove'))
      }
      // 右键点击灵动岛：唤出/切换双栏实景微卡（不抢占左键打开大面板与悬停胶囊的原本体验）
      if (input.right_clicked && !input.over_peek && !panelVisible.value && !islandInteractive.value) {
        rightClickNonce.value += 1
        return
      }
      // 左键点击刘海/胶囊本体打开面板：
      // 仅在普通点击穿透模式下由 Rust 钩子转发；当胶囊形变为交互式卡片时由 WebView 原生接收点击。
      if (input.clicked && !input.over_peek && !panelVisible.value && !islandInteractive.value && settings.value.notchClickOpensPanel) {
        if (dockExpanded.value) dockExpanded.value = false
        void invoke('toggle_panel')
        return
      }
      if (notificationVisible.value) {
        if (dockExpanded.value) dockExpanded.value = false
        return
      }
      if (forceExpanded.value) {
        if (dockExpanded.value) dockExpanded.value = false
        return
      }
      // 悬停展开只属于边缘停靠模式；常驻胶囊始终完整显示
      if (!dockMode.value) return
      const over = input.over || input.over_peek
      if (over) {
        if (collapseTimer !== null) {
          clearTimeout(collapseTimer)
          collapseTimer = null
        }
        // 85ms 悬停意图缓冲：光标划过屏幕顶部或点击刘海周围时绝不误触闪弹，真实停驻自然舒展
        if (!dockExpanded.value && expandTimer === null) {
          expandTimer = setTimeout(() => {
            expandTimer = null
            if (islandHover.value || peekHover.value) {
              dockExpanded.value = true
            }
          }, 85)
        }
      } else {
        if (expandTimer !== null) {
          clearTimeout(expandTimer)
          expandTimer = null
        }
        if (dockExpanded.value && collapseTimer === null) {
          collapseTimer = setTimeout(() => {
            dockExpanded.value = false
            collapseTimer = null
          }, 350)
        }
      }
    } catch {
      // command unavailable; ignore
    } finally {
      pollInFlight = false
    }
  }

  function ensurePolling() {
    if (!clickWakeListenerInstalled) {
      clickWakeListenerInstalled = true
      listen('island-click-instant', () => {
        void pollOnce()
      }).catch(() => {})
    }
    if (pollTimer !== null) return
    // 60ms 平稳悬停检测 + Rust 鼠标钩子 0ms 左右键即时唤醒
    pollTimer = setInterval(() => {
      void pollOnce()
    }, 60)
  }

  function stopPolling() {
    if (pollTimer !== null) {
      clearInterval(pollTimer)
      pollTimer = null
    }
    if (expandTimer !== null) {
      clearTimeout(expandTimer)
      expandTimer = null
    }
    if (collapseTimer !== null) {
      clearTimeout(collapseTimer)
      collapseTimer = null
    }
  }

  // Start/stop polling and register side-effect watchers once (singleton)
  if (!watchInstalled) {
    watchInstalled = true
    watch(
      interactiveMode,
      (on) => {
        if (on) ensurePolling()
        else {
          stopPolling()
          dockExpanded.value = false
        }
      },
      { immediate: true }
    )

    // 舞台默认点击穿透；仅在以下情况接收原生鼠标/拖放事件：
    // 1. 鼠标悬停在通知横幅上 (peekHover)
    // 2. 拖着文件靠近灵动岛 (dragNear)
    // 3. 灵动岛自身形变为展开的交互态微控卡片或暂存回执 (islandInteractive)
    watchEffect(() => {
      if (hiddenMode.value) return
      const shouldAcceptInput = (peekHover.value || dragNear.value || fileDragActive.value || islandInteractive.value) && !panelVisible.value
      const ignore = !shouldAcceptInput
      if (ignore === lastClickThrough) return
      lastClickThrough = ignore
      void invoke('set_click_through', { ignore })
    })

    // 普通穿透态由 Rust 钩子拦截落在岛矩形内的左键并触发面板开关；
    // 当岛形变为交互态 (islandInteractive) 时临时交回原生鼠标点击，让微控条按钮精准响应。
    watchEffect(() => {
      const hookCapture = interactiveMode.value && !(islandInteractive.value && !panelVisible.value)
      void invoke('set_island_click_capture', {
        enabled: hookCapture,
      })
    })

    watch([panelVisible, hiddenMode], ([panelOn, hidden]) => {
      if (panelOn || hidden) {
        islandInteractive.value = false
        fileDragActive.value = false
      }
    })

    // 完全隐藏模式 / 全屏游戏视频自动避让：灵动岛窗口整体隐藏（面板仍可通过快捷键/托盘打开）
    watchEffect(() => {
      const hiddenByFullscreen = settings.value.hideInFullscreen && fullscreenActive.value && !panelVisible.value
      const visible = !hiddenMode.value && !hiddenByFullscreen
      if (visible === lastIslandVisible) return
      lastIslandVisible = visible
      void invoke('set_island_visible', { visible })
    })
  }

  // Track panel visibility: event listener for instant updates, with initial sync.
  if (!panelListenerInstalled) {
    panelListenerInstalled = true
    invoke<boolean>('is_panel_visible').then((v) => { panelVisible.value = v }).catch(() => {})
    listen<string>('island-panel-motion', ({ payload }) => {
      if (payload === 'open') panelVisible.value = true
      else if (payload === 'close') panelVisible.value = false
    }).catch(() => {})
  }

  function setIslandInteractive(active: boolean) {
    islandInteractive.value = active && !panelVisible.value && !hiddenMode.value
  }

  function setFileDragActive(active: boolean) {
    fileDragActive.value = active && !panelVisible.value && !hiddenMode.value
  }

  return {
    dockMode,
    hiddenMode,
    dockExpanded,
    dockCollapsed,
    forceExpanded,
    islandHover,
    peekHover,
    dragNear,
    fileDragActive,
    islandInteractive,
    rightClickNonce,
    setIslandInteractive,
    setFileDragActive,
    stripProgress,
    stripColor,
    DOCK_STRIP_WINDOW_H,
  }
}
