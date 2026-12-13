import { computed, ref } from 'vue'
import { getVersion } from '@tauri-apps/api/app'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { open } from '@tauri-apps/plugin-shell'

export interface InAppUpdateInfo {
  current_version: string
  latest_version: string
  tag: string
  has_update: boolean
  release_notes: string
  published_at: string
  html_url: string
  asset_name: string | null
  asset_url: string | null
  asset_sha256: string | null
  asset_size: number
}

export interface UpdateDownloadProgress {
  stage: 'downloading' | 'extracting' | 'restarting'
  percent: number
  downloaded: number
  total: number
  message: string
}

const REPO = 'yunmin311/flow-isle'
const RELEASES_URL = `https://github.com/${REPO}/releases/latest`
const CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000
const LAST_CHECK_KEY = 'focus-island:fork-update-check'

const checking = ref(false)
const checked = ref(false)
const available = ref(false)
const installing = ref(false)
const latestTag = ref('')
const latestUrl = ref('')
const releaseNotes = ref('')
const publishedAt = ref('')
const assetName = ref<string | null>(null)
const assetUrl = ref<string | null>(null)
const assetSize = ref(0)
const assetSha256 = ref<string | null>(null)
const error = ref<string | null>(null)
const currentVersion = ref('')
const downloadProgress = ref<UpdateDownloadProgress | null>(null)
let progressListenerInstalled = false

async function loadCurrentVersion() {
  if (currentVersion.value) return
  try {
    currentVersion.value = await getVersion()
  } catch {
    currentVersion.value = ''
  }
}

function ensureProgressListener() {
  if (progressListenerInstalled || typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return
  progressListenerInstalled = true
  listen<UpdateDownloadProgress>('update-download-progress', ({ payload }) => {
    if (payload) {
      downloadProgress.value = payload
    }
  }).catch(() => {
    progressListenerInstalled = false
  })
}

export async function checkForkUpdate(force = false) {
  if (checking.value || installing.value) return
  const last = Number(localStorage.getItem(LAST_CHECK_KEY) || 0)
  if (!force && Date.now() - last < CHECK_INTERVAL_MS) return

  checking.value = true
  error.value = null
  try {
    await loadCurrentVersion()
    const info = await invoke<InAppUpdateInfo>('check_inapp_update')
    localStorage.setItem(LAST_CHECK_KEY, String(Date.now()))
    checked.value = true
    currentVersion.value = info.current_version || currentVersion.value
    latestTag.value = info.tag
    latestUrl.value = info.html_url || RELEASES_URL
    releaseNotes.value = info.release_notes || ''
    publishedAt.value = info.published_at || ''
    assetName.value = info.asset_name
    assetUrl.value = info.asset_url
    assetSize.value = info.asset_size || 0
    assetSha256.value = info.asset_sha256
    available.value = Boolean(info.has_update)
  } catch (e) {
    const msg = typeof e === 'string' ? e : (e as Error).message || '检查失败'
    error.value = msg.includes('403')
      ? 'GitHub 访问受限（403），请稍后重试'
      : msg.includes('网络')
        ? msg
        : '网络无法访问 GitHub，请稍后重试'
  } finally {
    checking.value = false
  }
}

export async function installInAppUpdate(): Promise<boolean> {
  if (installing.value || checking.value) return false
  if (!assetUrl.value || !assetName.value) {
    openLatestRelease()
    return false
  }
  ensureProgressListener()
  installing.value = true
  error.value = null
  downloadProgress.value = {
    stage: 'downloading',
    percent: 1,
    downloaded: 0,
    total: assetSize.value,
    message: '正在准备下载更新包…',
  }
  try {
    await invoke('download_and_install_update', {
      assetUrl: assetUrl.value,
      assetName: assetName.value,
      expectedSize: assetSize.value > 0 ? assetSize.value : null,
      expectedSha256: assetSha256.value,
    })
    return true
  } catch (e) {
    const msg = typeof e === 'string' ? e : (e as Error).message || '更新安装失败'
    error.value = msg
    installing.value = false
    downloadProgress.value = null
    return false
  }
}

export function openLatestRelease() {
  void open(latestUrl.value || RELEASES_URL)
}

export function useForkUpdate() {
  void loadCurrentVersion()
  ensureProgressListener()

  const canInAppInstall = computed(() => Boolean(available.value && assetUrl.value && assetName.value && assetSha256.value))

  const statusText = computed(() => {
    if (installing.value && downloadProgress.value) return downloadProgress.value.message
    if (checking.value) return '正在检查远端 Release…'
    if (error.value) return `检查失败：${error.value}`
    if (!checked.value) {
      return currentVersion.value ? `当前 v${currentVersion.value} · 点击检查更新` : '尚未检查'
    }
    if (available.value) {
      if (!canInAppInstall.value) return `发现新版本 ${latestTag.value}，请前往 Release 页面核验下载`
      return currentVersion.value
        ? `当前 v${currentVersion.value} → 发现新版本 ${latestTag.value}`
        : `发现新版本 ${latestTag.value}`
    }
    if (currentVersion.value && latestTag.value && latestTag.value.replace(/^v/i, '') !== currentVersion.value) {
      return `当前 v${currentVersion.value}（远端最新 ${latestTag.value}）`
    }
    return currentVersion.value ? `已是最新版本（v${currentVersion.value}）` : '已是最新版本'
  })

  return {
    checking,
    checked,
    available,
    installing,
    canInAppInstall,
    latestTag,
    latestUrl,
    releaseNotes,
    publishedAt,
    assetName,
    assetSize,
    downloadProgress,
    error,
    currentVersion,
    statusText,
    check: checkForkUpdate,
    install: installInAppUpdate,
    openLatest: openLatestRelease,
  }
}
