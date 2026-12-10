<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { open } from '@tauri-apps/plugin-shell'
import { getName, getVersion } from '@tauri-apps/api/app'
import appIcon from '../../src-tauri/icons/128x128.png'
import PixelSceneStrip from '../components/PixelSceneStrip.vue'
import { useSettings } from '../composables/useSettings'
import { triggerPixelBurstFromEvent } from '../utils/pixelSpark'

const emit = defineEmits<{ close: [] }>()

const { resolvedColorMode } = useSettings()
const appName = ref('FlowIsle')
const appVersion = ref('3.1.0')
const activeTab = ref<'changelog' | 'licenses'>('changelog')
const logoTapCount = ref(0)
const easterEggUnlocked = ref(false)
let logoTapResetTimer: number | null = null

function onLogoTap(event: MouseEvent) {
  logoTapCount.value += 1
  if (logoTapResetTimer !== null) window.clearTimeout(logoTapResetTimer)
  if (logoTapCount.value >= 5) {
    easterEggUnlocked.value = true
    logoTapCount.value = 0
    triggerPixelBurstFromEvent(event, 'gold', 14)
    return
  }
  triggerPixelBurstFromEvent(event, 'accent', 4)
  logoTapResetTimer = window.setTimeout(() => {
    logoTapCount.value = 0
    logoTapResetTimer = null
  }, 2400)
}

const githubUrl = 'https://github.com/yunmin311/flow-isle'
const upstreamUrl = 'https://github.com/ipfred/focus-island'
const flyIslandUrl = 'https://github.com/flyl1u/fly-island/tree/6acdc85bea085ab3023f8e91c742bcb1c709bc9e'

interface ChangelogEntry {
  version: string
  tag: string
  items: string[]
}

const changelog: ChangelogEntry[] = [
  {
    version: 'v3.1.0',
    tag: '右键指挥卡 · 磁吸文件口袋 · 伙伴指引',
    items: [
      '右键灵动岛双栏指挥卡：保留安静悬停与左键开主面板，右键即刻唤出专注待办快启 + 文件 / 剪贴板 / 电台三签微卡（含 8 频道速切与实时音量条），点击外部即收',
      '四段磁吸文件暂存口袋：拖文件到灵动岛经历靠近预热、伙伴探头虚线口袋、弹性吸入光波与岛内单行回执，零拷贝收入剪贴板「文件」栏并支持原生 CF_HDROP 一键 Ctrl+V 粘贴',
      '像素伙伴 5 步交互式新手指引：首发伙伴实时挑选、三大手势与快捷键图示、实时偏好微调，支持设置页随时重播',
      '防焦虑与游戏友好升级：未读红点三档开关（默认关闭 / 微点 / 数字）、面板自由尺寸调节、模块按需裁剪、全屏游戏自动隐匿并释放全局快捷键',
      'Windows 端原生应用内热更新（实时下载进度 + 原子替换重启）、里程碑徽章 × 伙伴相册闭环、以及全站 ClearType 亚像素清晰度与 0ms 点击唤醒优化',
    ],
  },
  {
    version: 'v3.0.0',
    tag: '全新独立架构',
    items: [
      'Mineral-Glass 矿石轻玻璃体系：6 套低饱和高净度全局主题（浅/深双色共 12 套）与 3 档纯静玻璃材质',
      '独立 Bento 桌面首页、精简 4 格底栏（首页 / 清单 / 消息 / 足迹）与多态实时灵动岛胶囊',
      '新增剪贴板历史中心：统一管理文本剪贴板与截图暂存架，一键复制、置顶、转待办/备忘',
      '新增累计打卡与任务累计完成榜，足迹/电台/待办三大页面全面重构，修复全站页面滚动',
      '自动屏蔽 Windows 截图工具重复纯文本镜像通知，保留带缩略图快捷跳转',
    ],
  },
  {
    version: 'v2.11.0',
    tag: '通知与内存优化',
    items: [
      'Windows 通知库毫秒级镜像（修复 WPNDB Order 回退）与 Win11 免打扰状态实时检测',
      '全站去凹槽化与丝滑阻尼过渡动效，WebView2 内存占用大幅优化至 ~227MB',
      '像素伴侣支持自定义昵称、互动抚摸、多态情绪气泡与 15 套专注兑换动态场景',
    ],
  },
  {
    version: 'v2.10.0',
    tag: '邮件与音频增强',
    items: [
      '内置多账号 IMAP 邮件直连阅读器与安全 HTML 净化渲染',
      '专注电台支持像素 LCD 频谱、分段音量、本地音频、M3U/PLS 及外部音视频提取',
      '提前结束番茄钟累计真实专注时长，修复跨日统计趋势与热力日历',
    ],
  },
  {
    version: 'v2.9.0',
    tag: '像素 × 玻璃初版',
    items: [
      '确立 Pixel × Liquid Glass 视觉语言，引入像素伴侣相册与灵动岛近距隐避',
      '上线 Markdown 备忘录、任务分组/重复计划与系统托盘快捷控制',
    ],
  },
]

const thirdPartyItems = [
  {
    name: 'ipfred/focus-island',
    license: 'MIT',
    url: upstreamUrl,
    desc: 'FlowIsle 早期双窗口番茄钟与灵动岛原型灵感来源。',
  },
  {
    name: 'flyl1u/fly-island (v3.0.8)',
    license: 'MIT',
    url: flyIslandUrl,
    desc: '借鉴 MIT 提交中的邮件阅读器 HTML 白名单、MIME 文本提取、Win32 消息窗口与 QQ 托盘唤起思路（已完全重写为 Vue 与本地受限 IMAP 传输，不含任何 GPL 版本代码）。',
  },
  {
    name: 'Tauri · Vue 3 · Vite · Tailwind CSS · Rust',
    license: 'MIT / Apache-2.0',
    url: 'https://v2.tauri.app',
    desc: '桌面容器、前端响应式框架与原生系统能力底层依赖。',
  },
]

const versionLabel = computed(() => `v${appVersion.value || '3.1.0'}`)

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    emit('close')
  }
}

onMounted(async () => {
  window.addEventListener('keydown', handleKeydown, true)
  try {
    appName.value = await getName()
    appVersion.value = await getVersion()
  } catch {
    appName.value = 'FlowIsle'
    appVersion.value = '3.1.0'
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown, true)
  if (logoTapResetTimer !== null) window.clearTimeout(logoTapResetTimer)
})

function openExternal(url: string) {
  open(url)
}

function onBackdropClick(event: MouseEvent) {
  if (event.target === event.currentTarget) {
    emit('close')
  }
}
</script>

<template>
  <div class="dialog-backdrop" role="dialog" aria-modal="true" aria-label="关于 FlowIsle" @click="onBackdropClick">
    <div class="dialog-container" @click.stop>
      <button type="button" class="dialog-close" aria-label="关闭关于弹窗" title="关闭 (Esc)" @click="emit('close')">
        ✕
      </button>

      <!-- Fixed Header -->
      <header class="dialog-head">
        <button type="button" class="app-icon-wrapper" title="FlowIsle" @click="onLogoTap">
          <img :src="appIcon" :alt="appName" class="app-icon" />
        </button>

        <div class="app-info">
          <div class="app-title-row">
            <h2 class="app-name">{{ appName }}</h2>
            <span class="app-version">{{ versionLabel }}</span>
          </div>
          <p class="app-origin">
            基于
            <button type="button" class="inline-link" @click="openExternal(upstreamUrl)">ipfred/focus-island</button>
            深度重构
          </p>
        </div>
      </header>

      <div class="about-voyage-banner">
        <PixelSceneStrip
          variant="voyage"
          :progress="0.62"
          phase="focus"
          :is-dark="resolvedColorMode === 'dark'"
          :active="true"
          :height="40"
          caption="FlowIsle · 桌面液态玻璃微缩生态"
        />
      </div>

      <Transition name="egg-pop">
        <div v-if="easterEggUnlocked" class="easter-egg-banner" role="status">
          ✦ 发现彩蛋：愿你常保不被打扰的心流 ✦
        </div>
      </Transition>

      <!-- Fixed 2-Tab Segmented Switcher -->
      <div class="about-tabs" role="tablist" aria-label="关于内容切换">
        <span
          class="about-tab-thumb"
          :style="{ '--tab-idx': activeTab === 'changelog' ? 0 : 1 }"
          aria-hidden="true"
        />
        <button
          type="button"
          role="tab"
          class="about-tab-btn"
          :class="{ active: activeTab === 'changelog' }"
          :aria-selected="activeTab === 'changelog'"
          @click="activeTab = 'changelog'"
        >
          更新日志
        </button>
        <button
          type="button"
          role="tab"
          class="about-tab-btn"
          :class="{ active: activeTab === 'licenses' }"
          :aria-selected="activeTab === 'licenses'"
          @click="activeTab = 'licenses'"
        >
          开源许可
        </button>
      </div>

      <!-- Fixed-Height Scrollable Body (Never Resizes Modal) -->
      <div class="dialog-scroll">
        <div v-if="activeTab === 'changelog'" class="changelog-list">
          <article v-for="(release, idx) in changelog" :key="release.version" class="release-card" :class="{ latest: idx === 0 }">
            <div class="release-head">
              <span class="release-ver">{{ release.version }}</span>
              <span class="release-tag">{{ release.tag }}</span>
            </div>
            <ul class="release-items">
              <li v-for="item in release.items" :key="item">{{ item }}</li>
            </ul>
          </article>
        </div>

        <div v-else class="licenses-list">
          <article v-for="entry in thirdPartyItems" :key="entry.name" class="license-card">
            <div class="license-head">
              <button type="button" class="license-name" @click="openExternal(entry.url)">
                {{ entry.name }} ↗
              </button>
              <span class="license-badge">{{ entry.license }}</span>
            </div>
            <p class="license-desc">{{ entry.desc }}</p>
          </article>

          <section class="mit-box">
            <div class="mit-title">MIT License Notice</div>
            <p class="mit-text">
              Copyright (c) 2026 FlowIsle Contributors · Copyright (c) 2026 flyl1u and contributors · Copyright (c) 2026 TixXin
            </p>
            <p class="mit-text">
              Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, subject to preserving the above copyright notice and this permission notice.
            </p>
          </section>
        </div>
      </div>

      <!-- Fixed Footer -->
      <footer class="links-row">
        <button type="button" class="link-btn primary" @click="openExternal(githubUrl)">
          <svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"/>
          </svg>
          <span>GitHub 仓库</span>
        </button>
        <button type="button" class="link-btn" @click="emit('close')">
          <span>完成</span>
        </button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
@reference "../styles.css";

.dialog-backdrop {
  position: fixed;
  inset: 0;
  border-radius: 22px;
  overflow: clip;
  background: color-mix(in srgb, #000 28%, transparent);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  z-index: 1000;
  animation: fade-in 0.16s ease-out;
}

@keyframes fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

/* Fixed-size secondary dialog: NEVER resizes with inner content */
.dialog-container {
  position: relative;
  width: 344px;
  height: 472px;
  max-width: calc(100vw - 28px);
  max-height: calc(100vh - 28px);
  padding: 16px 16px 14px;
  background: var(--v2-popover);
  border-radius: 16px;
  border: 1px solid var(--v2-line);
  box-shadow: 0 18px 44px var(--v2-shadow);
  display: flex;
  flex-direction: column;
  gap: 11px;
  overflow: hidden;
  color: var(--v2-ink);
  font-family: var(--font-ui);
  animation: dialog-rise 0.18s cubic-bezier(0.22, 1, 0.36, 1);
}

@keyframes dialog-rise {
  from {
    opacity: 0;
    transform: translate3d(0, 8px, 0);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}

.dialog-close {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 24px;
  height: 24px;
  border-radius: 7px;
  border: 1px solid var(--v2-line-soft);
  background: var(--ui-well);
  color: var(--v2-muted);
  font-size: 11px;
  line-height: 1;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background-color 140ms ease, color 140ms ease;
}

.dialog-close:hover {
  background: var(--ui-hover);
  color: var(--v2-ink);
}

.dialog-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-right: 28px;
  flex-shrink: 0;
}

.app-icon-wrapper {
  width: 50px;
  height: 50px;
  padding: 0;
  border: 1px solid var(--v2-line-soft);
  background: var(--v2-surface);
  border-radius: 13px;
  overflow: hidden;
  cursor: pointer;
  flex-shrink: 0;
  box-shadow: 0 4px 12px var(--v2-shadow);
  transition: transform 140ms cubic-bezier(0.22, 1.2, 0.36, 1);
}

.app-icon-wrapper:active {
  transform: scale(0.93);
}

.app-icon {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.app-info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.app-title-row {
  display: flex;
  align-items: center;
  gap: 7px;
}

.app-name {
  font-size: 16.5px;
  font-weight: 700;
  color: var(--v2-ink);
  margin: 0;
  line-height: 1.2;
}

.app-version {
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--v2-accent-soft);
  border: 1px solid color-mix(in srgb, var(--v2-accent) 26%, transparent);
  color: var(--v2-accent);
  font-size: 10.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.app-origin {
  margin: 0;
  font-size: 11px;
  color: var(--v2-muted);
  display: flex;
  align-items: center;
  gap: 3px;
  flex-wrap: wrap;
}

.inline-link {
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--v2-secondary);
  font-size: 11px;
  font-family: inherit;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.inline-link:hover {
  color: var(--v2-accent);
}

.about-voyage-banner {
  margin: 8px 0 10px;
  flex-shrink: 0;
}

.easter-egg-banner {
  padding: 5px 10px;
  border-radius: 9px;
  background: var(--v2-accent-soft);
  border: 1px solid color-mix(in srgb, var(--v2-accent) 30%, var(--v2-line));
  color: var(--v2-accent);
  font-size: 11px;
  font-weight: 600;
  text-align: center;
  flex-shrink: 0;
}

.egg-pop-enter-active,
.egg-pop-leave-active {
  transition: opacity 200ms ease, transform 200ms ease;
}

.egg-pop-enter-from,
.egg-pop-leave-to {
  opacity: 0;
  transform: translate3d(0, -4px, 0);
}

/* Segmented Tabs */
.about-tabs {
  position: relative;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  padding: 2px;
  border-radius: 10px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
  flex-shrink: 0;
}

.about-tab-thumb {
  position: absolute;
  top: 2px;
  bottom: 2px;
  left: 2px;
  width: calc((100% - 4px) / 2);
  border-radius: 7px;
  background: var(--v2-surface);
  border: 1px solid color-mix(in srgb, var(--v2-accent) 22%, var(--v2-line));
  box-shadow: var(--floating-pill-shadow);
  transform: translate3d(calc(var(--tab-idx, 0) * 100%), 0, 0);
  transition: transform 200ms cubic-bezier(0.22, 1.06, 0.36, 1);
  pointer-events: none;
}

.about-tab-btn {
  position: relative;
  z-index: 1;
  height: 27px;
  border: 0;
  background: transparent;
  color: var(--v2-muted);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 550;
  cursor: pointer;
  border-radius: 7px;
  transition: color 140ms ease;
}

.about-tab-btn:hover {
  color: var(--v2-ink);
}

.about-tab-btn.active {
  color: var(--v2-accent);
  font-weight: 650;
}

/* Fixed Scroll Body */
.dialog-scroll {
  flex: 1 1 0;
  min-height: 0;
  min-width: 0;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
  padding-right: 4px;
}

.dialog-scroll::-webkit-scrollbar {
  width: 4px;
}

.dialog-scroll::-webkit-scrollbar-track {
  background: transparent;
}

.dialog-scroll::-webkit-scrollbar-thumb {
  background: var(--ui-hover);
  border-radius: 2px;
}

.changelog-list,
.licenses-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.release-card,
.license-card {
  padding: 10px 11px;
  border-radius: 11px;
  background: var(--v2-surface);
  border: 1px solid var(--v2-line-soft);
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.release-card.latest {
  border-color: color-mix(in srgb, var(--v2-accent) 32%, var(--v2-line-soft));
  background:
    radial-gradient(ellipse at 92% 8%, var(--v2-glow), transparent 64%),
    var(--v2-surface);
}

.release-head,
.license-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.release-ver {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--v2-ink);
  font-variant-numeric: tabular-nums;
}

.release-card.latest .release-ver {
  color: var(--v2-accent);
}

.release-tag,
.license-badge {
  font-size: 9.5px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--ui-well);
  color: var(--v2-secondary);
  white-space: nowrap;
  flex-shrink: 0;
}

.release-card.latest .release-tag {
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
}

.release-items {
  margin: 0;
  padding-left: 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.release-items li {
  font-size: 11px;
  line-height: 1.5;
  color: var(--v2-secondary);
  overflow-wrap: anywhere;
}

.license-name {
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--v2-ink);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 650;
  text-align: left;
  cursor: pointer;
  min-width: 0;
  overflow-wrap: anywhere;
}

.license-name:hover {
  color: var(--v2-accent);
}

.license-desc {
  margin: 0;
  font-size: 11px;
  line-height: 1.55;
  color: var(--v2-secondary);
  overflow-wrap: anywhere;
}

.mit-box {
  padding: 10px 11px;
  border-radius: 10px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.mit-title {
  font-size: 10.5px;
  font-weight: 700;
  color: var(--v2-secondary);
  letter-spacing: 0.03em;
}

.mit-text {
  margin: 0;
  font-size: 10px;
  line-height: 1.55;
  color: var(--v2-muted);
  overflow-wrap: anywhere;
  word-break: break-word;
}

/* Fixed Footer */
.links-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--v2-line-soft);
  flex-shrink: 0;
}

.link-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--v2-line-soft);
  background: var(--ui-well);
  color: var(--v2-secondary);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 550;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
}

.link-btn:hover {
  background: var(--ui-hover);
  color: var(--v2-ink);
}

.link-btn.primary {
  background: var(--v2-surface);
  color: var(--v2-ink);
  border-color: var(--v2-line);
}

.link-btn.primary:hover {
  border-color: color-mix(in srgb, var(--v2-accent) 36%, var(--v2-line));
  color: var(--v2-accent);
}

.link-btn .icon {
  width: 14px;
  height: 14px;
}
</style>
