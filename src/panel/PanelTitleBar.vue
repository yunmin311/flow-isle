<script setup lang="ts">
import { computed } from 'vue'
import { useCompanion, companionDisplayName, installCompanionReactionListener } from '../composables/useCompanion'
import { useRadio } from '../composables/useRadio'
import PixelIcon from '../components/PixelIcon.vue'
import CompanionEmote, { type CompanionEmoteKind } from '../components/CompanionEmote.vue'

interface TitleIconSpec {
  fill?: string
  paths: string[]
  rects?: Array<{ x: number; y: number; w: number; h: number; rx?: number }>
}

const { selectedCompanion, activeReaction } = useCompanion()
installCompanionReactionListener()
const { playing: radioPlaying, currentStation } = useRadio()

const companionName = computed(() => companionDisplayName(selectedCompanion.value))
const titlebarEmote = computed<CompanionEmoteKind | null>(() => {
  const r = activeReaction.value
  if (r) {
    if (r.kind === 'mail') return 'mail'
    if (r.kind === 'notif') return 'notif'
    return 'heart'
  }
  if (radioPlaying.value) return 'music'
  return null
})

const props = withDefaults(
  defineProps<{
    title?: string
    isBrand?: boolean
    icon?: TitleIconSpec
    searchQuery?: string
    searchPlaceholder?: string
    showSearch?: boolean
    showClipboard?: boolean
    showRadio?: boolean
    clipboardActive?: boolean
    radioActive?: boolean
    settingsActive?: boolean
  }>(),
  {
    showClipboard: true,
    showRadio: true,
  },
)

const emit = defineEmits<{
  close: []
  openCompanion: []
  openClipboard: []
  openRadio: []
  openSettings: []
  'update:searchQuery': [value: string]
}>()

const fallbackIcon: TitleIconSpec = {
  fill: 'M4.75 9.25L10 4.25l5.25 5v6.75h-3.5v-4.25h-3.5V16h-3.5z',
  paths: [
    'M3 10L10 3.75L17 10',
    'M4.75 9.25V16.25H15.25V9.25',
    'M8.25 16.25V11.75H11.75V16.25',
  ],
}
const displayIcon = computed(() => props.icon ?? fallbackIcon)
</script>

<template>
  <div class="titlebar">
    <div class="titlebar-main">
      <!-- FlowIsle Refined Floating-Island Brand Emblem (Home) -->
      <span v-if="isBrand" class="titlebar-brand-badge" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 20 20" fill="none">
          <!-- Floating Island Capsule -->
          <rect x="2.25" y="4" width="15.5" height="7.5" rx="3.75" class="emblem-island" />
          <!-- Left live pulse dot -->
          <circle cx="6.25" cy="7.75" r="1.25" class="emblem-spark" />
          <!-- Center crisp diamond core -->
          <path d="M11.5 5.75L13.5 7.75L11.5 9.75L9.5 7.75Z" class="emblem-core" />
          <!-- Calm flow ripples beneath island -->
          <path d="M5 14.25H15" class="emblem-wave-1" stroke-width="1.5" stroke-linecap="round" />
          <path d="M7.5 16.75H12.5" class="emblem-wave-2" stroke-width="1.4" stroke-linecap="round" />
        </svg>
      </span>
      <!-- Sub-page Refined Duotone Icon Badge -->
      <span v-else class="titlebar-icon" aria-hidden="true">
        <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">
          <path v-if="displayIcon.fill" :d="displayIcon.fill" fill="currentColor" fill-opacity="0.14" stroke="none" />
          <rect
            v-for="(r, ri) in displayIcon.rects"
            :key="`title-rect-${ri}`"
            :x="r.x"
            :y="r.y"
            :width="r.w"
            :height="r.h"
            :rx="r.rx ?? 0"
          />
          <path
            v-for="(path, index) in displayIcon.paths"
            :key="`title-icon-${index}`"
            :d="path"
          />
        </svg>
      </span>
      <span class="titlebar-title" :class="{ 'is-brand': isBrand }">{{ title || 'FlowIsle' }}</span>
    </div>

    <div v-if="showSearch" class="titlebar-search">
      <PixelIcon name="search" :size="12" class="search-icon" />
      <input
        :value="searchQuery"
        type="text"
        class="search-input"
        :placeholder="searchPlaceholder || '搜索当前分类...'"
        @input="emit('update:searchQuery', ($event.target as HTMLInputElement).value)"
        @keydown.esc.stop.prevent="searchQuery ? emit('update:searchQuery', '') : ($event.target as HTMLInputElement).blur()"
      />
      <button
        v-if="searchQuery"
        class="search-clear"
        type="button"
        aria-label="清除搜索"
        @click="emit('update:searchQuery', '')"
      >
        <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
        </svg>
      </button>
    </div>
    <div v-else class="titlebar-spacer"></div>

    <div class="titlebar-actions">
      <button
        v-if="showClipboard"
        type="button"
        class="titlebar-util-btn"
        :class="{ active: clipboardActive }"
        aria-label="剪贴板暂存"
        title="剪贴板暂存（文本 · 截图 · 文件）"
        @click="emit('openClipboard')"
      >
        <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="4.5" y="4.25" width="11" height="12.75" rx="1.75" fill="currentColor" fill-opacity="0.1" stroke="none" />
          <rect x="7.25" y="2.5" width="5.5" height="2.75" rx="0.9" />
          <path d="M7.25 4H5.5a1.5 1.5 0 0 0-1.5 1.5v10a1.5 1.5 0 0 0 1.5 1.5h9a1.5 1.5 0 0 0 1.5-1.5v-10A1.5 1.5 0 0 0 14.5 4h-1.75" />
          <path d="M7.25 9.25h5.5M7.25 12.5h3.75" />
        </svg>
      </button>

      <button
        v-if="showRadio"
        type="button"
        class="titlebar-util-btn"
        :class="{ active: radioActive, 'is-playing': radioPlaying }"
        aria-label="专注电台"
        :title="radioPlaying ? `专注电台 · 播放中：${currentStation?.name ?? '专注电台'}` : '专注电台'"
        @click="emit('openRadio')"
      >
        <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M7.75 14V5.25L15.75 3.75v8.5" />
          <circle cx="5.75" cy="14" r="2" fill="currentColor" fill-opacity="0.16" />
          <circle cx="13.75" cy="12.25" r="2" fill="currentColor" fill-opacity="0.16" />
        </svg>
        <span v-if="radioPlaying" class="util-live-dot" aria-hidden="true" />
      </button>

      <button
        type="button"
        class="titlebar-util-btn"
        :class="{ active: settingsActive }"
        aria-label="设置"
        title="设置"
        @click="emit('openSettings')"
      >
        <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="10" cy="10" r="3" fill="currentColor" fill-opacity="0.12" />
          <path d="M10 2.75v2M10 15.25v2M2.75 10h2M15.25 10h2M4.88 4.88l1.4 1.4M13.72 13.72l1.4 1.4M15.12 4.88l-1.4 1.4M6.28 13.72l-1.4 1.4" />
        </svg>
      </button>

      <button
        type="button"
        class="companion-button"
        :class="{ 'is-reacting': Boolean(activeReaction) }"
        :aria-label="`查看${companionName}陪伴相册`"
        :title="activeReaction ? `${companionName} · ${activeReaction.whisper}` : companionName"
        @click="emit('openCompanion')"
      >
        <img :src="selectedCompanion.sitUrl" alt="" width="18" height="18" class="titlebar-companion-img" />
        <CompanionEmote v-if="titlebarEmote" :kind="titlebarEmote" compact />
      </button>

      <button class="btn-close" @click="$emit('close')" title="收起面板" aria-label="收起面板">✕</button>
    </div>
  </div>
</template>

<style scoped>
.titlebar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 44px;
  padding: 0 12px 0 13px;
  background: transparent;
  border-bottom: 1px solid var(--v2-line-soft);
  cursor: default;
  user-select: none;
  -webkit-user-select: none;
  flex-shrink: 0;
}

.titlebar-main {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex-shrink: 0;
}

.titlebar-brand-badge,
.titlebar-icon {
  width: 24px;
  height: 24px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.titlebar-brand-badge {
  background: color-mix(in srgb, var(--v2-accent) 12%, var(--v2-surface));
  border: 1px solid color-mix(in srgb, var(--v2-accent) 26%, var(--v2-line-soft));
  box-shadow: inset 0 1px 0 var(--v2-specular);
}

.emblem-island {
  fill: var(--v2-accent);
}

.emblem-core {
  fill: var(--v2-on-accent);
}

.emblem-spark {
  fill: var(--v2-on-accent);
  opacity: 0.72;
}

.emblem-wave-1 {
  stroke: var(--v2-accent);
  opacity: 0.52;
}

.emblem-wave-2 {
  stroke: var(--v2-accent);
  opacity: 0.28;
}

.titlebar-icon {
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
  color: var(--v2-accent);
}

.titlebar-icon svg {
  display: block;
}

.titlebar-title {
  font-size: 13.5px;
  font-weight: 650;
  color: var(--v2-ink);
  letter-spacing: 0.01em;
  white-space: nowrap;
}

.titlebar-title.is-brand {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.titlebar-spacer {
  flex: 1;
}

.titlebar-search {
  flex: 1 1 140px;
  min-width: 0;
  max-width: 210px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 9px;
  height: 28px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
  border-radius: 8px;
  transition: background-color 160ms ease, border-color 160ms ease, box-shadow 160ms ease;
}

.titlebar-search:focus-within {
  background: var(--v2-surface);
  border-color: color-mix(in srgb, var(--v2-accent) 50%, transparent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--v2-accent) 12%, transparent);
}

.search-icon {
  color: var(--v2-muted);
  flex-shrink: 0;
}

.titlebar-search:focus-within .search-icon {
  color: var(--v2-accent);
}

.search-input {
  flex: 1;
  min-width: 0;
  background: transparent;
  border: none;
  outline: none;
  color: var(--v2-ink);
  font-size: 11.5px;
  font-family: inherit;
  padding: 0;
}

.search-input::placeholder {
  color: var(--v2-muted);
}

.search-clear {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: none;
  background: var(--ui-hover);
  color: var(--v2-muted);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  flex-shrink: 0;
  transition: background-color 140ms ease, color 140ms ease;
}

.search-clear:hover {
  background: var(--ui-pressed);
  color: var(--v2-ink);
}

.titlebar-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.titlebar-actions button {
  position: relative;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--v2-muted);
  font-size: 12px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  transition: background-color 160ms ease, color 160ms ease, border-color 160ms ease;
}

.titlebar-actions .titlebar-util-btn:hover {
  background: var(--ui-hover);
  color: var(--v2-ink);
}

.titlebar-actions .titlebar-util-btn.active {
  background: var(--v2-surface);
  border-color: color-mix(in srgb, var(--v2-accent) 26%, var(--v2-line));
  color: var(--v2-accent);
  box-shadow: var(--floating-pill-shadow);
}

.titlebar-actions .titlebar-util-btn.is-playing {
  color: var(--v2-accent);
}

.util-live-dot {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 4px;
  height: 4px;
  border-radius: 1px;
  background: var(--v2-accent);
  animation: util-dot-pulse 1.5s steps(2, end) infinite;
}

@keyframes util-dot-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.3; }
}

.titlebar-actions .companion-button {
  border-radius: 8px;
}

.titlebar-actions .companion-button img {
  display: block;
  width: 18px;
  height: 18px;
  image-rendering: pixelated;
}

.titlebar-actions .companion-button:hover {
  background: var(--ui-hover);
}

.titlebar-actions .companion-button.is-reacting .titlebar-companion-img {
  animation: titlebar-companion-hop 0.42s steps(2, end) 2;
}

@keyframes titlebar-companion-hop {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-2px); }
}

.titlebar-actions .btn-close {
  border-radius: 8px;
  background: var(--ui-well);
  color: var(--v2-muted);
  font-size: 11px;
  line-height: 1;
}

.titlebar-actions .btn-close:hover {
  background: var(--ui-hover);
  color: var(--v2-ink);
}

@media (prefers-reduced-motion: reduce) {
  .util-live-dot {
    animation: none;
  }
}
</style>
