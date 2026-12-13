<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { open } from '@tauri-apps/plugin-shell'
import { getName, getVersion } from '@tauri-apps/api/app'
import appIcon from '../../src-tauri/icons/128x128.png'
import { triggerPixelBurstFromEvent } from '../utils/pixelSpark'

const emit = defineEmits<{ close: [] }>()

const appName = ref('FlowIsle')
const appVersion = ref(__APP_VERSION__)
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

interface ChangelogSection {
  title?: string
  items: string[]
}

interface ChangelogEntry {
  version: string
  date?: string
  sections: ChangelogSection[]
}

function parseChangelog(markdown: string): ChangelogEntry[] {
  const entries: ChangelogEntry[] = []
  let release: ChangelogEntry | undefined
  let section: ChangelogSection | undefined
  const clean = (text: string) => text.replace(/\*\*(.+?)\*\*|`([^`]+)`/g, '$1$2')

  for (const line of markdown.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (/^##\s/.test(trimmed)) {
      const heading = /^##\s+(v\d+\.\d+\.\d+)(?: - (\d{4}-\d{2}-\d{2}))?$/.exec(trimmed)
      release = heading ? { version: heading[1], date: heading[2], sections: [] } : undefined
      if (release) entries.push(release)
      section = undefined
      continue
    }
    if (!release) continue

    const subheading = /^###\s+(.+)$/.exec(trimmed)
    if (subheading) {
      section = { title: clean(subheading[1]), items: [] }
      release.sections.push(section)
      continue
    }

    const bullet = /^\s*-\s+(.+)$/.exec(line)
    if (bullet) {
      if (!section) {
        section = { items: [] }
        release.sections.push(section)
      }
      section.items.push(clean(bullet[1].trim()))
    }
  }
  return entries
}

const changelog = parseChangelog(__CHANGELOG_MD__)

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

const versionLabel = computed(() => `v${appVersion.value || __APP_VERSION__}`)

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    emit('close')
  }
}

onMounted(async () => {
  window.addEventListener('keydown', handleKeydown, true)
  const [name, version] = await Promise.allSettled([getName(), getVersion()])
  if (name.status === 'fulfilled') appName.value = name.value
  if (version.status === 'fulfilled') appVersion.value = version.value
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
              <time v-if="release.date" class="release-tag" :datetime="release.date">{{ release.date }}</time>
            </div>
            <template v-for="(section, sectionIndex) in release.sections" :key="sectionIndex">
              <h3 v-if="section.title" class="release-section-title">{{ section.title }}</h3>
              <ul v-if="section.items.length" class="release-items">
                <li v-for="(item, itemIndex) in section.items" :key="itemIndex">{{ item }}</li>
              </ul>
            </template>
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

.release-section-title {
  margin: 2px 0 0;
  font-size: 11px;
  font-weight: 650;
  color: var(--v2-ink);
  overflow-wrap: anywhere;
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
