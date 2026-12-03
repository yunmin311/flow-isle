<script setup lang="ts">
import { computed } from 'vue'
import type { ToastAction } from '../composables/useNotifications'

const props = defineProps<{
  data: {
    key: string
    kind?: 'system' | 'email' | 'email-history' | 'task' | 'focus-missed' | 'screenshot' | 'file-stash'
    app: string
    title: string
    body: string
    badgeCount?: number
    thumbnail?: string
    actions?: ToastAction[]
  } | null
  scale: number
}>()

const emit = defineEmits<{ open: []; action: [action: ToastAction]; hold: []; resume: [] }>()

const openHint = computed(() => {
  if (props.data?.kind === 'file-stash') return '打开剪贴板「文件」栏'
  if (props.data?.kind === 'screenshot') return '查看通知中心的截图记录'
  if (props.data?.kind === 'focus-missed') return '查看专注期间错过的通知'
  if (props.data?.kind === 'email-history') return '查看补收邮件'
  if (props.data?.kind === 'email') return '打开邮箱'
  if (props.data?.kind === 'task') return '打开任务'
  return '打开通知来源'
})

const appName = computed(() => props.data?.app?.trim() ?? '')
const title = computed(() => {
  const t = props.data?.title?.trim() ?? ''
  return t || appName.value || '系统通知'
})
const sub = computed(() => {
  const b = props.data?.body?.trim() ?? ''
  if (b) return b
  return appName.value && appName.value !== title.value ? appName.value : '来自系统通知中心'
})
const initial = computed(() => {
  if (props.data?.kind === 'focus-missed' && typeof props.data.badgeCount === 'number') {
    return props.data.badgeCount > 99 ? '99+' : String(props.data.badgeCount)
  }
  return appName.value ? Array.from(appName.value)[0] : ''
})
</script>

<template>
  <transition name="peek">
    <div
      v-if="data"
      class="peek-banner"
      :style="{ '--peek-scale': scale }"
      role="button"
      :title="openHint"
      :aria-label="openHint"
      tabindex="0"
      @keydown.enter.prevent="emit('open')"
      @keydown.space.prevent="emit('open')"
      @click="emit('open')"
      @mouseenter="emit('hold')"
      @mouseleave="emit('resume')"
    >
      <div v-if="data.thumbnail" class="peek-thumb-wrap">
        <img :src="data.thumbnail" alt="截图预览" class="peek-thumb" />
      </div>
      <div v-else class="peek-icon">
        <span v-if="initial" class="peek-initial">{{ initial }}</span>
        <svg
          v-else
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
      </div>
      <div class="peek-text">
        <div class="peek-line">
          <span v-if="appName && appName !== title" class="peek-app">{{ appName }}</span>
          <span class="peek-title">{{ title }}</span>
        </div>
        <div class="peek-sub">{{ sub }}</div>
        <div v-if="data.actions?.length" class="peek-actions" @click.stop>
          <button
            v-for="(act, idx) in data.actions.slice(0, 2)"
            :key="`${act.label}-${idx}`"
            type="button"
            class="peek-action-btn"
            :title="act.activation_type === 'protocol' ? `执行 ${act.label}` : '由来源应用处理，点击切回该应用'"
            @click.stop="emit('action', act)"
          >
            {{ act.label }}
          </button>
        </div>
      </div>
      <svg
        class="peek-chevron"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M9 18l6-6-6-6" />
      </svg>
    </div>
  </transition>
</template>

<style scoped>
@reference "../styles.css";

.peek-banner {
  width: calc(392px * var(--peek-scale, 1));
  min-height: calc(62px * var(--peek-scale, 1));
  border-radius: calc(20px * var(--peek-scale, 1));
  background: var(--notif-bg);
  border: 1px solid var(--notif-border);
  box-shadow: var(--notif-shadow);
  display: flex;
  align-items: center;
  gap: calc(10px * var(--peek-scale, 1));
  padding: calc(8px * var(--peek-scale, 1)) calc(14px * var(--peek-scale, 1));
  pointer-events: auto;
  cursor: pointer;
  contain: layout style paint;
  transition: filter 0.18s ease;
}

.peek-thumb-wrap {
  width: calc(46px * var(--peek-scale, 1));
  height: calc(34px * var(--peek-scale, 1));
  border-radius: calc(7px * var(--peek-scale, 1));
  overflow: hidden;
  border: 1px solid var(--v2-line);
  background: var(--ui-well);
  flex-shrink: 0;
}

.peek-thumb {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.peek-actions {
  display: flex;
  align-items: center;
  gap: calc(6px * var(--peek-scale, 1));
  margin-top: calc(3px * var(--peek-scale, 1));
}

.peek-action-btn {
  padding: calc(2px * var(--peek-scale, 1)) calc(8px * var(--peek-scale, 1));
  border-radius: calc(6px * var(--peek-scale, 1));
  border: 1px solid var(--v2-line);
  background: var(--ui-well);
  color: var(--v2-ink);
  font-size: calc(10.5px * var(--peek-scale, 1));
  font-weight: 600;
  line-height: 1.35;
  cursor: pointer;
  max-width: calc(120px * var(--peek-scale, 1));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: background 140ms ease, border-color 140ms ease, color 140ms ease;
}

.peek-action-btn:hover {
  background: var(--v2-accent);
  border-color: var(--v2-accent);
  color: var(--v2-on-accent);
}

.peek-banner:hover {
  filter: brightness(1.08);
}

.peek-icon {
  min-width: calc(26px * var(--peek-scale, 1));
  height: calc(26px * var(--peek-scale, 1));
  padding: 0 calc(4px * var(--peek-scale, 1));
  border-radius: 5px;
  background: var(--v2-accent);
  color: var(--v2-on-accent);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.peek-icon svg {
  width: calc(17px * var(--peek-scale, 1));
  height: calc(17px * var(--peek-scale, 1));
}

.peek-initial {
  font-size: calc(11px * var(--peek-scale, 1));
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.peek-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: calc(3px * var(--peek-scale, 1));
}

.peek-line {
  display: flex;
  align-items: center;
  gap: calc(7px * var(--peek-scale, 1));
  min-width: 0;
}

.peek-app {
  flex-shrink: 0;
  max-width: 45%;
  font-size: calc(10px * var(--peek-scale, 1));
  color: var(--notif-sub-color);
  background: var(--notif-icon-bg);
  padding: calc(2px * var(--peek-scale, 1)) calc(6px * var(--peek-scale, 1));
  border-radius: calc(4px * var(--peek-scale, 1));
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.peek-title {
  font-size: calc(14px * var(--peek-scale, 1));
  font-weight: 700;
  color: var(--notif-title-color);
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.peek-sub {
  font-size: calc(12px * var(--peek-scale, 1));
  color: var(--notif-sub-color);
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.peek-chevron {
  width: calc(13px * var(--peek-scale, 1));
  height: calc(13px * var(--peek-scale, 1));
  color: var(--notif-sub-color);
  opacity: 0.5;
  flex-shrink: 0;
}

.peek-enter-active {
  animation: peek-in 180ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
}

.peek-leave-active {
  animation: peek-out 140ms ease-in both;
}

@keyframes peek-in {
  from {
    opacity: 0;
    transform: translate3d(0, -6px, 0);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}

@keyframes peek-out {
  from {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
  to {
    opacity: 0;
    transform: translate3d(0, -4px, 0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .peek-enter-active,
  .peek-leave-active,
  .peek-banner {
    animation: none;
    transition: none;
  }
}
</style>
