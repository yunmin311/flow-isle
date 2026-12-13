import { ref, computed, watch, watchEffect } from 'vue'
import { readTextFile, writeTextFile, mkdir, BaseDirectory } from '@tauri-apps/plugin-fs'
import { emit } from '@tauri-apps/api/event'
import { enable, disable, isEnabled } from '@tauri-apps/plugin-autostart'

export interface ThemePreset {
  id: string
  name: string
  focusColor: string
  breakColor: string
  idleColor: string
  alertColor: string
  lightShell: string
  lightSurface: string
  darkShell: string
  darkSurface: string
  darkFocusColor: string
  darkBreakColor: string
}

export type ColorMode = 'dark' | 'light' | 'system'

export type IslandDisplayMode = 'resident' | 'dock' | 'hidden'

/** 纯 CSS 面板材质：液态琉璃、微雾凝霜、静谧哑光。 */
export type PanelGlass = 'bright' | 'frost' | 'acrylic'

/** 未读消息徽标显示模式：关闭（零焦虑）/ 柔和微点（无数字）/ 显示未读数 */
export type UnreadBadgeMode = 'off' | 'dot' | 'count'

export interface EnabledModules {
  radio: boolean
  clipboard: boolean
  notifications: boolean
  counters: boolean
}

export const DEFAULT_ENABLED_MODULES: EnabledModules = {
  radio: true,
  clipboard: true,
  notifications: true,
  counters: true,
}

export const PANEL_WIDTH_MIN = 340
export const PANEL_WIDTH_MAX = 560
export const PANEL_HEIGHT_MIN = 480
export const PANEL_HEIGHT_MAX = 760

export const PANEL_SIZE_PRESETS = [
  { id: 'compact', label: '紧凑', width: 372, height: 540 },
  { id: 'standard', label: '标准', width: 420, height: 600 },
  { id: 'large', label: '宽适', width: 476, height: 672 },
] as const

export type SystemNotificationMirrorMode = 'all' | 'selected'

export type EmailProvider = 'qq' | '163' | '126' | 'gmail' | 'outlook' | 'custom'

export interface EmailAccount {
  id: string
  provider: EmailProvider
  address: string
  host: string
  enabled: boolean
}

export function migrateEmailAccounts(value: Partial<Settings>): EmailAccount[] {
  if (Array.isArray(value.emailAccounts)) return value.emailAccounts
  return value.emailAddress?.trim() ? [{ id: 'legacy', provider: value.emailProvider ?? 'qq', address: value.emailAddress.trim(), host: value.emailImapHost ?? '', enabled: !!value.emailEnabled }] : []
}

export interface Settings {
  islandOpacity: number      // 灵动岛不透明度 0.2~1.0，值越大越不透明
  panelOpacity: number       // 面板不透明度 0.2~1.0，值越大越不透明
  islandScale: number        // 灵动岛缩放比例 0.5~1.5
  panelWidth: number         // 面板逻辑宽度 340~560
  panelHeight: number        // 面板逻辑高度 480~760
  islandDisplayMode: IslandDisplayMode  // 灵动岛显示方式：常驻 / 边缘停靠 / 完全隐藏
  panelGlass: PanelGlass      // 面板玻璃质感
  glassRefraction: boolean    // Windows 桌面背板采样 + WebGL2 真实边缘折射
  unreadBadgeMode: UnreadBadgeMode // 未读消息红点模式：off / dot / count
  hideInFullscreen: boolean  // 全屏游戏/视频时自动隐匿灵动岛
  enabledModules: EnabledModules // 按需裁剪可选模块
  notchClickOpensPanel: boolean // 点击刘海/胶囊是否打开面板（关闭则仅快捷键/托盘）
  focusDuration: number
  breakDuration: number
  dailyPomodoroTarget: number // 每日番茄目标 1~24
  colorMode: ColorMode
  activeThemeId: string
  idleMottos: string[]       // 空闲时轮播的激励语，空数组则用内置默认
  shortcutKey: string        // 全局快捷键，如 "Alt+Space"
  autoCheckUpdates: boolean  // 启动后自动检查更新
  notificationSound: boolean // 通知提示音开关
  autoLaunch: boolean       // 开机自动启动
  systemNotificationMirror: boolean     // 镜像 Windows 系统通知到通知中心与岛内 peek
  systemNotificationMirrorMode: SystemNotificationMirrorMode // all=全部（可屏蔽）；selected=只镜像允许列表
  systemNotificationMutedApps: string[] // 全部模式下不镜像的来源（应用名或 AUMID）
  systemNotificationAllowedApps: string[] // 只镜像模式下允许的来源（应用名或 AUMID）
  systemNotificationKnownSources: string[] // 自动/探针发现的来源，持久保留
  systemNotificationSilentInFocus: boolean // 番茄专注运行中暂停系统和邮件的岛内提示及通知记录
  emailAccounts: EmailAccount[]
  socialReminders: boolean
  emailEnabled: boolean        // 邮件提醒开关
  emailProvider: EmailProvider // QQ / 163 / 126 / Gmail / Outlook / 自定义
  emailAddress: string         // 邮箱地址（授权码存 Windows 凭据管理器）
  emailImapHost: string        // 自定义邮箱的 IMAP 服务器
  onboardingCompleted: boolean // 是否已完成像素伙伴新手指引
  settingsVersion: number      // 迁移版本；2 = 透明度改为不透明度语义
}

export const presetThemes: ThemePreset[] = [
  {
    id: 'mono',
    name: '静墨雾灰',
    focusColor: '#2f3642',
    breakColor: '#4d7b6a',
    idleColor: '#727b8a',
    alertColor: '#b28244',
    lightShell: '#eaedf1',
    lightSurface: '#f6f7f9',
    darkShell: '#16181d',
    darkSurface: '#20232b',
    darkFocusColor: '#cfd5df',
    darkBreakColor: '#73a895',
  },
  {
    id: 'ocean',
    name: '北欧海雾',
    focusColor: '#396a88',
    breakColor: '#4a7e70',
    idleColor: '#688090',
    alertColor: '#b58347',
    lightShell: '#e3ebf0',
    lightSurface: '#f3f7fa',
    darkShell: '#141c23',
    darkSurface: '#1d2833',
    darkFocusColor: '#77a9c6',
    darkBreakColor: '#72ad9d',
  },
  {
    id: 'liquid',
    name: '暖砂陶韵',
    focusColor: '#a35b3e',
    breakColor: '#567d62',
    idleColor: '#847466',
    alertColor: '#b5803d',
    lightShell: '#ede7de',
    lightSurface: '#f9f6f0',
    darkShell: '#1c1815',
    darkSurface: '#27221e',
    darkFocusColor: '#cf8e6d',
    darkBreakColor: '#80ad8c',
  },
  {
    id: 'forest',
    name: '松雾青瓷',
    focusColor: '#3d6f5a',
    breakColor: '#497e73',
    idleColor: '#6b8176',
    alertColor: '#b38447',
    lightShell: '#e4ece7',
    lightSurface: '#f4f8f5',
    darkShell: '#141c18',
    darkSurface: '#1d2822',
    darkFocusColor: '#7ab298',
    darkBreakColor: '#7ab3a8',
  },
  {
    id: 'lavender',
    name: '暮雾紫丁',
    focusColor: '#685591',
    breakColor: '#527d71',
    idleColor: '#776f8d',
    alertColor: '#b5834b',
    lightShell: '#e9e6f0',
    lightSurface: '#f6f4fa',
    darkShell: '#181620',
    darkSurface: '#23202f',
    darkFocusColor: '#a695ce',
    darkBreakColor: '#79ad9d',
  },
  {
    id: 'cyber',
    name: '烟霞玫瑰',
    focusColor: '#9b5066',
    breakColor: '#537e6d',
    idleColor: '#846f78',
    alertColor: '#b68148',
    lightShell: '#eee7e9',
    lightSurface: '#f9f5f6',
    darkShell: '#1c1619',
    darkSurface: '#281f24',
    darkFocusColor: '#cb899b',
    darkBreakColor: '#7cae9b',
  },
]

const SETTINGS_FILE = 'focus-island/settings.json'

const DEFAULT_SETTINGS: Settings = {
  islandOpacity: 0.92,
  panelOpacity: 0.92,
  islandScale: 1.0,
  panelWidth: 420,
  panelHeight: 600,
  islandDisplayMode: 'dock',
  panelGlass: 'frost',
  glassRefraction: true,
  unreadBadgeMode: 'off',
  hideInFullscreen: true,
  enabledModules: { ...DEFAULT_ENABLED_MODULES },
  notchClickOpensPanel: true,
  focusDuration: 25,
  breakDuration: 5,
  dailyPomodoroTarget: 8,
  colorMode: 'system',
  activeThemeId: 'liquid',
  idleMottos: [],
  shortcutKey: 'Alt+Space',
  autoCheckUpdates: true,
  notificationSound: true,
  autoLaunch: true,
  systemNotificationMirror: true,
  systemNotificationMirrorMode: 'all',
  systemNotificationMutedApps: [],
  systemNotificationAllowedApps: [],
  systemNotificationKnownSources: [],
  systemNotificationSilentInFocus: true,
  emailAccounts: [],
  socialReminders: true,
  emailEnabled: false,
  emailProvider: 'qq',
  emailAddress: '',
  emailImapHost: '',
  onboardingCompleted: false,
  settingsVersion: 2,
}

const settings = ref<Settings>({ ...DEFAULT_SETTINGS })
const loaded = ref(false)
let loading: Promise<void> | undefined
let pendingSave = Promise.resolve()
let suppressEmit = false
let systemSchemeListenerBound = false

function normalizeColorMode(mode: unknown): ColorMode {
  if (mode === 'dark' || mode === 'light' || mode === 'system') return mode
  return 'system'
}

function normalizePanelGlass(mode: unknown): PanelGlass {
  if (mode === 'bright' || mode === 'frost' || mode === 'acrylic') return mode
  return 'frost'
}

function normalizeUnreadBadgeMode(mode: unknown): UnreadBadgeMode {
  if (mode === 'off' || mode === 'dot' || mode === 'count') return mode
  return 'off'
}

function normalizePanelWidth(value: unknown): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 420
  return Math.min(PANEL_WIDTH_MAX, Math.max(PANEL_WIDTH_MIN, num))
}

function normalizePanelHeight(value: unknown): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 600
  return Math.min(PANEL_HEIGHT_MAX, Math.max(PANEL_HEIGHT_MIN, num))
}

function normalizeDailyPomodoroTarget(value: unknown): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : DEFAULT_SETTINGS.dailyPomodoroTarget
  return Math.min(24, Math.max(1, num))
}

function normalizeEnabledModules(raw: unknown): EnabledModules {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_ENABLED_MODULES }
  const obj = raw as Partial<EnabledModules>
  return {
    radio: obj.radio !== false,
    clipboard: obj.clipboard !== false,
    notifications: obj.notifications !== false,
    counters: obj.counters !== false,
  }
}

export function resolveColorMode(mode: ColorMode): 'dark' | 'light' {
  if (mode !== 'system') return mode
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return 'dark'
}

/** 系统通知镜像是否应处理这条通知（总开关、自身通知、来源过滤） */
export function shouldMirrorSystemNotification(app: string, aumid: string): boolean {
  if (!settings.value.systemNotificationMirror) return false
  const appName = (app ?? '').trim().toLowerCase()
  const appId = (aumid ?? '').trim().toLowerCase()
  if (!settings.value.socialReminders && (appId.startsWith('flowisle.social.') || ['qq', '微信', 'wechat', 'weixin'].includes(appName))) return false
  if (appId.includes('com.focus-island')) return false

  const matches = (entry: string) => {
    const key = entry.trim().toLowerCase()
    return key.length > 0 && (key === appName || key === appId)
  }

  if ((settings.value.systemNotificationMirrorMode ?? 'all') === 'selected') {
    const allowed = settings.value.systemNotificationAllowedApps ?? []
    if (allowed.length === 0) return false
    return allowed.some(matches)
  }

  const muted = settings.value.systemNotificationMutedApps ?? []
  return !muted.some(matches)
}

/** 记住探针/事件里出现过的系统通知来源，供设置页长期展示 */
export function rememberSystemNotificationSource(app: string, aumid: string) {
  if (!settings.value.systemNotificationMirror) return
  const name = (app || aumid || '').trim()
  if (!name) return
  const list = settings.value.systemNotificationKnownSources ?? []
  if (list.some(entry => entry.toLowerCase() === name.toLowerCase())) return
  settings.value.systemNotificationKnownSources = [...list, name].slice(-80)
}

/** 通知记录对应的来源键：优先应用名，其次 AUMID */
export function systemNotificationSourceKey(app?: string, aumid?: string): string {
  return (app ?? '').trim() || (aumid ?? '').trim()
}

/** 当前模式下该来源是否已被排除（all=黑名单；selected=白名单） */
export function isSystemNotificationSourceBlocked(app: string, aumid: string): boolean {
  const appName = (app ?? '').trim().toLowerCase()
  const appId = (aumid ?? '').trim().toLowerCase()
  if (!settings.value.socialReminders && (appId.startsWith('flowisle.social.') || ['qq', '微信', 'wechat', 'weixin'].includes(appName))) return false
  if (!appName && !appId) return false

  const matches = (entry: string) => {
    const key = entry.trim().toLowerCase()
    return key.length > 0 && (key === appName || key === appId)
  }

  if ((settings.value.systemNotificationMirrorMode ?? 'all') === 'selected') {
    const allowed = settings.value.systemNotificationAllowedApps ?? []
    return !allowed.some(matches)
  }

  const muted = settings.value.systemNotificationMutedApps ?? []
  return muted.some(matches)
}

const resolvedColorModeRef = ref<'dark' | 'light'>(resolveColorMode('system'))

function onSystemSchemeChange() {
  resolvedColorModeRef.value = resolveColorMode(settings.value.colorMode)
  if (settings.value.colorMode === 'system') applyThemeToDOM()
}

function ensureSystemSchemeListener() {
  if (systemSchemeListenerBound) return
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return

  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', onSystemSchemeChange)
  } else if (typeof mq.addListener === 'function') {
    mq.addListener(onSystemSchemeChange)
  }
  systemSchemeListenerBound = true
}

function hexToRgb(value: string): [number, number, number] {
  const hex = value.trim().replace('#', '')
  if (hex.length === 6 || hex.length === 8) {
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ]
  }
  return [255, 250, 240]
}

function applyThemeToDOM() {
  const theme = presetThemes.find(t => t.id === settings.value.activeThemeId)
    ?? (settings.value.activeThemeId === 'classic'
      ? {
          id: 'classic',
          name: '赤陶朱红',
          focusColor: '#9e4e40',
          breakColor: '#557d62',
          idleColor: '#7b7370',
          alertColor: '#b58140',
          lightShell: '#eee9e4',
          lightSurface: '#f9f6f3',
          darkShell: '#1c1716',
          darkSurface: '#28211f',
          darkFocusColor: '#cc8577',
          darkBreakColor: '#7dad8c',
        }
      : presetThemes[2])
  const root = document.documentElement
  const resolvedColorMode = resolveColorMode(settings.value.colorMode)
  resolvedColorModeRef.value = resolvedColorMode
  const glass = normalizePanelGlass(settings.value.panelGlass)
  root.dataset.colorMode = resolvedColorMode
  root.dataset.themeId = theme.id
  root.dataset.panelGlass = glass
  root.dataset.glassRefraction = settings.value.glassRefraction !== false ? 'on' : 'off'
  root.style.setProperty('--island-scale', String(settings.value.islandScale))

  // 整体矿石玻璃基底：拉宽 20% ~ 100% 动态范围，100% 时三档均达到真正完全实心（alpha = 1.000）
  const computed = getComputedStyle(root)
  const shell = hexToRgb(computed.getPropertyValue('--v2-shell'))
  const panelOpacity = Math.min(1, Math.max(0.2, settings.value.panelOpacity))
  const islandOpacity = Math.min(1, Math.max(0.2, settings.value.islandOpacity))
  const opacityProgress = (panelOpacity - 0.2) / 0.8
  const islandProgress = (islandOpacity - 0.2) / 0.8
  const dark = resolvedColorMode === 'dark'

  // 三档玻璃在低/中不透明度保持清晰层次，拉满 100% 时一律严格实心（1.000）
  const panelAlpha = glass === 'bright'
    ? 0.24 + 0.76 * Math.pow(opacityProgress, 1.12)
    : glass === 'frost'
      ? 0.34 + 0.66 * opacityProgress
      : 0.48 + 0.52 * Math.pow(opacityProgress, 0.85)

  const islandAlpha = glass === 'bright'
    ? 0.26 + 0.74 * Math.pow(islandProgress, 1.1)
    : glass === 'frost'
      ? 0.36 + 0.64 * islandProgress
      : 0.50 + 0.50 * Math.pow(islandProgress, 0.85)

  const surfaceAlpha = glass === 'bright'
    ? 0.52 + 0.48 * opacityProgress
    : glass === 'frost'
      ? 0.64 + 0.36 * opacityProgress
      : 0.78 + 0.22 * opacityProgress

  // 仅在 bright 模式且非完全实心时给极微弱的光学通透提亮
  const panelColor = glass === 'bright' && panelOpacity < 0.995
    ? shell.map(channel => Math.min(255, Math.round(channel + (dark ? 6 : (255 - channel) * 0.08))))
    : shell
  const islandColor = glass === 'bright' && islandOpacity < 0.995
    ? shell.map(channel => Math.min(255, Math.round(channel + (dark ? 6 : (255 - channel) * 0.08))))
    : shell
  root.style.setProperty('--panel-shell-bg', panelAlpha >= 0.999 ? `rgb(${panelColor.join(', ')})` : `rgba(${panelColor.join(', ')}, ${panelAlpha.toFixed(3)})`)
  root.style.setProperty('--island-shell-bg', islandAlpha >= 0.999 ? `rgb(${islandColor.join(', ')})` : `rgba(${islandColor.join(', ')}, ${islandAlpha.toFixed(3)})`)
  root.style.setProperty('--surface-alpha', surfaceAlpha >= 0.999 ? '1' : surfaceAlpha.toFixed(3))
}

async function load() {
  try {
    const raw = await readTextFile(SETTINGS_FILE, { baseDir: BaseDirectory.AppData })
    const parsed = JSON.parse(raw) as Partial<Settings>
    const legacyOpacity = (parsed.settingsVersion ?? 1) < 2
    suppressEmit = true
    try {
      settings.value = {
        ...DEFAULT_SETTINGS,
        ...parsed,
        emailAccounts: migrateEmailAccounts(parsed),
        colorMode: normalizeColorMode(parsed.colorMode),
        panelGlass: normalizePanelGlass(parsed.panelGlass),
        glassRefraction: parsed.glassRefraction !== false,
        unreadBadgeMode: normalizeUnreadBadgeMode(parsed.unreadBadgeMode),
        hideInFullscreen: parsed.hideInFullscreen !== false,
        enabledModules: normalizeEnabledModules(parsed.enabledModules),
        panelWidth: normalizePanelWidth(parsed.panelWidth),
        panelHeight: normalizePanelHeight(parsed.panelHeight),
        dailyPomodoroTarget: normalizeDailyPomodoroTarget(parsed.dailyPomodoroTarget),
        ...(legacyOpacity ? { islandOpacity: 0.92, panelOpacity: 0.92, settingsVersion: 2 } : {}),
      }
    } finally {
      suppressEmit = false
    }
  } catch {
    suppressEmit = true
    try {
      settings.value = { ...DEFAULT_SETTINGS }
    } finally {
      suppressEmit = false
    }
  }
  loaded.value = true
  // Sync autoLaunch with OS autostart state
  try {
    const enabled = await isEnabled()
    settings.value.autoLaunch = enabled
  } catch {
    // autostart plugin unavailable (e.g. unsupported platform)
  }
  if (settings.value.autoLaunch) {
    enable().catch(() => {})
  }
}

function save() {
  if (!loaded.value) return
  const snapshot = JSON.stringify(settings.value)
  pendingSave = pendingSave.then(async () => {
  try {
    await mkdir('focus-island', { baseDir: BaseDirectory.AppData, recursive: true })
    await writeTextFile(SETTINGS_FILE, snapshot, { baseDir: BaseDirectory.AppData })
  } catch (e) {
    console.error('Failed to save settings')
  }
  })
}

// 滑杆拖动期间仅在单次同步写入内抑制落盘/广播，绝不阻塞非滑杆设置（如显示方式/边缘停靠）的即时同步
let suppressLiveMutation = false
let hasUncommittedLivePatch = false
let persistFlushScheduled = false

function flushPersistAndEmit() {
  persistFlushScheduled = false
  if (!loaded.value) return
  hasUncommittedLivePatch = false
  save()
  emit('settings-changed', settings.value)
}

function schedulePersistAndEmit() {
  if (!loaded.value || persistFlushScheduled) return
  persistFlushScheduled = true
  queueMicrotask(() => {
    if (persistFlushScheduled) flushPersistAndEmit()
  })
}

/** 拖动中调用：仅更新内存并立即应用本地 CSS 预览，不触发落盘和跨窗口广播 */
export function updateSettingsLive(patch: Partial<Settings>) {
  hasUncommittedLivePatch = true
  suppressLiveMutation = true
  try {
    Object.assign(settings.value, patch)
  } finally {
    suppressLiveMutation = false
  }
  applyThemeToDOM()
}

/** 拖动结束（change / pointerup / 失焦 / 页面切换）调用：一次性持久化并广播 */
export function commitSettings() {
  if (!hasUncommittedLivePatch) return
  flushPersistAndEmit()
}

watch(settings, () => {
  if (suppressEmit || suppressLiveMutation) return
  schedulePersistAndEmit()
}, { deep: true, flush: 'sync' })

watch(() => settings.value.autoLaunch, (val) => {
  if (!loaded.value) return
  if (val) {
    enable().catch(() => { settings.value.autoLaunch = false })
  } else {
    disable().catch(() => {})
  }
})

watchEffect(() => {
  if (loaded.value) applyThemeToDOM()
})

const activeTheme = computed(() =>
  presetThemes.find(t => t.id === settings.value.activeThemeId) ?? presetThemes[0]
)

function applyExternalSettings(newSettings: Settings) {
  const merged: Settings = {
    ...DEFAULT_SETTINGS,
    ...newSettings,
    emailAccounts: migrateEmailAccounts(newSettings),
    colorMode: normalizeColorMode(newSettings.colorMode),
    panelGlass: normalizePanelGlass(newSettings.panelGlass),
    glassRefraction: newSettings.glassRefraction !== false,
    unreadBadgeMode: normalizeUnreadBadgeMode(newSettings.unreadBadgeMode),
    hideInFullscreen: newSettings.hideInFullscreen !== false,
    enabledModules: normalizeEnabledModules(newSettings.enabledModules),
    panelWidth: normalizePanelWidth(newSettings.panelWidth),
    panelHeight: normalizePanelHeight(newSettings.panelHeight),
    dailyPomodoroTarget: normalizeDailyPomodoroTarget(newSettings.dailyPomodoroTarget),
  }
  if (loaded.value && JSON.stringify(settings.value) === JSON.stringify(merged)) {
    return
  }
  suppressEmit = true
  try {
    settings.value = merged
    loaded.value = true
  } finally {
    suppressEmit = false
  }
}

export function useSettings() {
  ensureSystemSchemeListener()
  if (!loaded.value) loading ??= load()

  function resetSettings() {
    settings.value = {
      ...DEFAULT_SETTINGS,
      emailAccounts: settings.value.emailAccounts,
      onboardingCompleted: settings.value.onboardingCompleted,
    }
    applyThemeToDOM()
  }

  return { settings, settingsReady: loaded, activeTheme, resolvedColorMode: resolvedColorModeRef, applyThemeToDOM, applyExternalSettings, resetSettings, updateSettingsLive, commitSettings }
}
