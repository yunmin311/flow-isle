<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount, onDeactivated } from 'vue'
import { useTasks, type Task, isTaskDoneOnDate, todayString } from '../composables/useTasks'
import { useTimerBridge } from '../composables/useTimerBridge'
import { useTaskGroups } from '../composables/useTaskGroups'
import { useSettings } from '../composables/useSettings'
import { useCompanion, resolveIslandCompanionSprite, companionDisplayName, triggerCompanionReaction, ALBUM_MINUTES } from '../composables/useCompanion'
import { useRadio } from '../composables/useRadio'
import { useNotifications } from '../composables/useNotifications'
import { useScreenshots } from '../composables/useScreenshots'
import { useClipboardHistory } from '../composables/useClipboardHistory'
import { useFileShelf } from '../composables/useFileShelf'
import { useCounters } from '../composables/useCounters'
import { useDailyStats } from '../composables/useDailyStats'
import { useMemos, getCategoryColor } from '../composables/useMemos'
import PixelSceneStrip from '../components/PixelSceneStrip.vue'
import PixelTomatoRow from '../components/PixelTomatoRow.vue'
import StatNumber from '../components/StatNumber.vue'
import CompanionEmote, { type CompanionEmoteKind } from '../components/CompanionEmote.vue'
import { triggerPixelBurstFromEvent, triggerPixelBurstAtElement, triggerPixelDissolveAtElement } from '../utils/pixelSpark'

const emit = defineEmits<{
  close: []
  openCompanion: []
  openTodo: []
  openMemos: []
  openNotifications: []
  openClipboard: []
  openCounters: []
  openRadio: []
  openStats: []
}>()

const { groups } = useTaskGroups()

const {
  tasks,
  recentFocusTasks: recentTasks,
  addTask,
  setTaskPriority,
  incrementPomodoro,
  toggleComplete,
} = useTasks()

const {
  start,
  pause,
  resume,
  running,
  activeTaskId,
  activeTaskTitle,
  activeSubtaskTitle,
  displayTime,
  progress,
  totalDuration,
  phase,
  pendingNotification,
  abandon,
  skipBreak,
  confirmNotification,
  extendNotification,
  dismissNotification,
} = useTimerBridge()

const { settings, resolvedColorMode } = useSettings()
const { selectedCompanion, companionRecord, getCompanionStage, activeReaction } = useCompanion()
const { playing: radioPlaying, currentStation, toggle: toggleRadio } = useRadio()
const { records: notifRecords, unreadCount } = useNotifications()
const { records: screenshotRecords } = useScreenshots()
const { records: clipboardRecords } = useClipboardHistory()
const { records: fileRecords } = useFileShelf()
const { pinnedCounters, incrementCounter, currentTodayCount } = useCounters()
const { todayStat } = useDailyStats()
const { memos } = useMemos()

// 快速专注：不依赖 TODO，直接用虚拟任务启动一个番茄
const QUICK_TASK_ID = 'quick-focus'
const QUICK_TASK_TITLE = '快速专注'
const quickActive = computed(() => activeTaskId.value === QUICK_TASK_ID)

function startQuick() {
  if (activeTaskId.value) return
  start(QUICK_TASK_ID, QUICK_TASK_TITLE)
}

const progressPercent = computed(() => `${Math.max(0, Math.min(1, progress.value)) * 100}%`)

const heroVoyageLabel = computed(() => {
  if (pendingNotification.value === 'focus-done') return '本轮专注已完成 · 点击开始休息'
  if (pendingNotification.value === 'break-done') return '休息已结束 · 点击继续专注'
  if (!activeTaskId.value) return '点击小船立即起航专注'

  const segment = phase.value === 'break' ? '休息航段' : '本轮专注已航行'
  const percent = Math.round(progress.value * 100)
  return `${segment} ${percent}% · 点击${running.value ? '暂停' : '继续'}`
})

const heroEyebrow = computed(() => {
  if (pendingNotification.value === 'focus-done') return '专注结束'
  if (pendingNotification.value === 'break-done') return '休息结束'
  return phase.value === 'break' ? '休息' : '专注'
})

const heroTitle = computed(() => {
  if (pendingNotification.value === 'focus-done') return '这一轮专注已完成'
  if (pendingNotification.value === 'break-done') return '休息好了，继续下一轮？'
  if (activeTaskId.value) return activeTaskTitle.value ?? '专注中'
  return '准备开始一段专注'
})

const heroStatus = computed(() => {
  if (pendingNotification.value === 'focus-done') return '等待开始休息'
  if (pendingNotification.value === 'break-done') return '休息完成'
  if (activeTaskId.value) return running.value ? '进行中' : '已暂停'
  if (partialFocusNote.value) return partialFocusNote.value
  return '待开始'
})

const heroMinutes = computed(() => Math.round(totalDuration.value / 60))

const companionSummary = computed(() => {
  const animal = selectedCompanion.value
  const rec = companionRecord(animal.id)
  const stage = getCompanionStage(rec.minutes, rec.collectedAt)
  const mode = pendingNotification.value
    ? 'done'
    : running.value
      ? phase.value === 'break'
        ? 'break'
        : 'focus'
      : 'idle'
  const sprite = resolveIslandCompanionSprite(animal, mode, Math.floor(rec.minutes / 5))
  const progressText = rec.minutes < ALBUM_MINUTES ? `${rec.minutes}/${ALBUM_MINUTES}m` : `${rec.minutes}m`
  const r = activeReaction.value
  let emote: CompanionEmoteKind | null = null
  if (r) {
    emote = r.kind === 'mail' ? 'mail' : r.kind === 'notif' ? 'notif' : 'heart'
  } else if (phase.value === 'break' && activeTaskId.value) {
    emote = 'sleep'
  } else if (radioPlaying.value) {
    emote = 'music'
  }
  return {
    animal,
    displayName: companionDisplayName(animal),
    rec,
    stage,
    sprite,
    progressText,
    emote,
    statusText: r ? r.whisper : stage.label,
    reacting: Boolean(r),
  }
})

// --- Bento Live Telemetry ---
const latestNotification = computed(() => {
  const unread = notifRecords.value.find(r => !r.read)
  return unread ?? notifRecords.value[0] ?? null
})

const inboxHeadline = computed(() => {
  const rec = latestNotification.value
  if (!rec) return '一片安静，暂无消息'
  return rec.title || rec.detail || rec.app || '新消息'
})

const inboxMeta = computed(() => {
  const total = notifRecords.value.length
  return total > 0 ? `共 ${total} 条通知与邮件` : '系统通知 · 多账号邮件'
})

const pendingTodoCount = computed(() =>
  tasks.value.filter(t => !isTaskDoneOnDate(t, todayString.value)).length,
)

const totalMemoCount = computed(() => memos.value.length)
const totalClipboardCount = computed(() => clipboardRecords.value.length + screenshotRecords.value.length + fileRecords.value.length)

function handleHeroAction(event?: MouseEvent) {
  if (pendingNotification.value) {
    triggerPixelBurstFromEvent(event, pendingNotification.value === 'focus-done' ? 'break' : 'accent', 8)
    confirmNotification()
    return
  }
  if (activeTaskId.value) {
    if (running.value) pause()
    else {
      triggerPixelBurstFromEvent(event, phase.value === 'break' ? 'break' : 'accent', 6)
      resume()
    }
    return
  }
  triggerPixelBurstFromEvent(event, 'accent', 8)
  startQuick()
}

function handleToggleRadio(event: MouseEvent) {
  triggerPixelBurstFromEvent(event, 'accent', 4)
  void toggleRadio()
}

// --- Quick-add state ---
const newTitle = ref('')
const quickAddRef = ref<HTMLInputElement | null>(null)
const heroRef = ref<HTMLElement | null>(null)
const partialFocusNote = ref('')
let partialNoteTimer: number | null = null

function onPartialFocusRecorded(event: Event) {
  const mins = (event as CustomEvent<{ minutes?: number }>).detail?.minutes
  if (!mins || mins <= 0) return
  partialFocusNote.value = `已计入本次专注 ${mins} 分钟`
  if (partialNoteTimer !== null) window.clearTimeout(partialNoteTimer)
  partialNoteTimer = window.setTimeout(() => {
    partialFocusNote.value = ''
    partialNoteTimer = null
  }, 4000)
}

if (typeof window !== 'undefined') {
  window.addEventListener('flowisle:partial-focus-recorded', onPartialFocusRecorded)
}

onBeforeUnmount(() => {
  if (partialNoteTimer !== null) window.clearTimeout(partialNoteTimer)
  if (typeof window !== 'undefined') {
    window.removeEventListener('flowisle:partial-focus-recorded', onPartialFocusRecorded)
  }
})

watch(pendingNotification, (next, prev) => {
  if (!prev && (next === 'focus-done' || next === 'break-done')) {
    triggerPixelBurstAtElement(heroRef.value, next === 'focus-done' ? 'gold' : 'break', 10, 'center')
    triggerCompanionReaction('done')
  }
})

// --- Title scroll animation ---
type ScrollPhase = 'start' | 'scroll' | 'end'
interface ScrollState {
  taskId: string
  container: HTMLElement
  text: HTMLElement
  frameId: number | null
  offset: number
  waitFrames: number
  phase: ScrollPhase
}

const SCROLL_SPEED = 0.5
const START_WAIT_FRAMES = 30
const END_WAIT_FRAMES = 60
let activeScroll: ScrollState | null = null

function startScroll(taskId: string, eventTarget: EventTarget | null) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const containerEl = eventTarget as HTMLElement | null
  if (!containerEl) return
  const textEl = containerEl.querySelector('.task-title-text') as HTMLElement | null
  if (!textEl) return
  const overflow = textEl.scrollWidth - containerEl.clientWidth
  if (overflow <= 0) return
  stopScroll()
  textEl.style.transform = 'translateX(0)'
  activeScroll = { taskId, container: containerEl, text: textEl, frameId: null, offset: 0, waitFrames: START_WAIT_FRAMES, phase: 'start' }
  scheduleNextScrollFrame()
}

function scheduleNextScrollFrame() {
  if (!activeScroll) return
  activeScroll.frameId = requestAnimationFrame(runScrollFrame)
}

function runScrollFrame() {
  const state = activeScroll
  if (!state) return
  if (!state.container.isConnected || !state.text.isConnected) {
    stopScroll(state.taskId)
    return
  }
  const overflow = state.text.scrollWidth - state.container.clientWidth
  if (overflow <= 0) {
    stopScroll(state.taskId)
    return
  }
  if (state.phase !== 'scroll') {
    state.waitFrames -= 1
    if (state.waitFrames <= 0) {
      if (state.phase === 'end') {
        state.offset = 0
        state.text.style.transform = 'translateX(0)'
      }
      state.phase = 'scroll'
    }
    scheduleNextScrollFrame()
    return
  }
  state.offset += SCROLL_SPEED
  if (state.offset >= overflow) {
    state.offset = overflow
    state.text.style.transform = `translateX(-${overflow}px)`
    state.phase = 'end'
    state.waitFrames = END_WAIT_FRAMES
  } else {
    state.text.style.transform = `translateX(-${state.offset}px)`
  }
  scheduleNextScrollFrame()
}

function stopScroll(taskId?: string) {
  if (!activeScroll) return
  if (taskId && activeScroll.taskId !== taskId) return
  if (activeScroll.frameId !== null) cancelAnimationFrame(activeScroll.frameId)
  activeScroll.text.style.transform = 'translateX(0)'
  activeScroll = null
}

onDeactivated(() => { stopScroll() })
onBeforeUnmount(() => { stopScroll() })

// --- Quick-add ---
async function handleInput(event: KeyboardEvent) {
  if (event.key === 'Enter') {
    event.preventDefault()
    const t = newTitle.value.trim()
    if (!t) return
    const task = addTask(t)
    newTitle.value = ''
    triggerPixelBurstAtElement(quickAddRef.value, 'accent', 4, 'right')
    if (event.shiftKey) {
      setTaskPriority(task.id, 1)
      start(task.id, task.title)
      emit('close')
    }
  }
}

// --- Timer Controls ---
function handleStartTask(task: Task, event?: MouseEvent) {
  if (activeTaskId.value === task.id) {
    if (running.value) pause()
    else {
      triggerPixelBurstFromEvent(event, phase.value === 'break' ? 'break' : 'accent', 6)
      resume()
    }
  } else {
    triggerPixelBurstFromEvent(event, 'accent', 7)
    start(task.id, task.title)
  }
}

function isDoneToday(task: Task): boolean {
  return isTaskDoneOnDate(task, todayString.value)
}

function handleDoneTask(taskId: string, event: MouseEvent) {
  const task = tasks.value.find(item => item.id === taskId)
  const doneToday = task ? isDoneToday(task) : false
  if (activeTaskId.value === taskId) {
    if (!doneToday) incrementPomodoro(taskId)
    abandon()
  }
  toggleComplete(taskId)
  if (task && !doneToday && isDoneToday(task)) {
    const checkbox = event.currentTarget
    if (checkbox instanceof HTMLButtonElement && window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      checkbox.dataset.completing = ''
    }
    triggerCompanionReaction('task-done')
  }
}
</script>

<template>
  <div class="home-page bento-deck">
    <!-- Bento 1: Focus Engine × Live Companion Hero -->
    <section ref="heroRef" class="focus-hero" :class="{ 'is-break': phase === 'break', 'is-running': running }" tabindex="-1" aria-label="专注计时">
      <div class="hero-top-row">
        <div class="hero-eyebrow">
          <span class="pixel-status" aria-hidden="true"></span>
          <span>{{ heroEyebrow }}</span>
          <span v-if="activeSubtaskTitle" class="hero-subtask">· {{ activeSubtaskTitle }}</span>
        </div>

        <button
          type="button"
          class="hero-companion-pill"
          :class="{ 'is-reacting': companionSummary.reacting }"
          :title="`${companionSummary.displayName} · ${companionSummary.statusText}`"
          @click="emit('openCompanion')"
        >
          <span class="companion-sprite-wrap">
            <img
              :src="companionSummary.sprite.url"
              :width="companionSummary.sprite.width"
              :height="companionSummary.sprite.height"
              alt=""
              class="companion-sprite"
            />
            <CompanionEmote v-if="companionSummary.emote" :kind="companionSummary.emote" compact />
          </span>
          <span class="companion-name">{{ companionSummary.displayName }}</span>
          <span class="companion-meter">{{ companionSummary.progressText }}</span>
        </button>
      </div>

      <h1>{{ heroTitle }}</h1>

      <div class="hero-clock">
        <span class="hero-time mono-num" :aria-label="`剩余 ${displayTime}`">{{ displayTime }}</span>
      </div>

      <div class="hero-tomatoes">
        <PixelTomatoRow
          :completed="todayStat.pomodoros"
          :target="settings.dailyPomodoroTarget"
          :active="Boolean(activeTaskId && running)"
          :phase="phase"
          :size="17"
        />
      </div>

      <div class="bayer-progress" aria-hidden="true">
        <div class="bayer-progress-track">
          <div
            class="bayer-progress-bar bayer-progress-fill"
            :class="{ 'is-running': running }"
            :style="{ width: progressPercent }"
          />
        </div>
      </div>

      <div class="hero-meta">
        <span>{{ heroMinutes }} 分钟</span>
        <span>{{ heroStatus }}</span>
      </div>

      <div class="hero-actions">
        <template v-if="pendingNotification === 'focus-done'">
          <button class="primary-action" @click="triggerPixelBurstFromEvent($event, 'break', 8); confirmNotification()">
            <svg class="px-btn-icon" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="square" aria-hidden="true">
              <path d="M3 6h7.5v4.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6z" />
              <path d="M10.5 7.25h1.75a1.5 1.5 0 0 1 0 3H10.5" />
              <path d="M5.25 3v1.25M8.25 3v1.25" />
            </svg>
            <span>开始休息</span>
          </button>
          <button class="quiet-action" @click="extendNotification(5)">+5m</button>
          <button class="quiet-action" @click="dismissNotification()">结束</button>
        </template>
        <template v-else-if="pendingNotification === 'break-done'">
          <button class="primary-action" @click="triggerPixelBurstFromEvent($event, 'accent', 8); confirmNotification()">
            <svg class="btn-icon" width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M7.5 5.2v13.6a1 1 0 0 0 1.52.85l10.8-6.8a1 1 0 0 0 0-1.7L9.02 4.35a1 1 0 0 0-1.52.85Z" />
            </svg>
            <span>继续专注</span>
          </button>
          <button class="quiet-action" @click="dismissNotification()">结束</button>
        </template>
        <template v-else>
          <button class="primary-action" @click="handleHeroAction($event)">
            <svg v-if="activeTaskId && running" class="btn-icon" width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <rect x="6" y="4.5" width="4" height="15" rx="1" />
              <rect x="14" y="4.5" width="4" height="15" rx="1" />
            </svg>
            <svg v-else class="btn-icon" width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M7.5 5.2v13.6a1 1 0 0 0 1.52.85l10.8-6.8a1 1 0 0 0 0-1.7L9.02 4.35a1 1 0 0 0-1.52.85Z" />
            </svg>
            <span>{{ activeTaskId ? (running ? '暂停' : '继续') : '开始专注' }}</span>
          </button>
          <button v-if="activeTaskId && phase === 'break'" class="quiet-action" @click="skipBreak()">跳过</button>
          <button v-if="activeTaskId" class="quiet-action" @click="abandon()">停止</button>
        </template>
      </div>

      <button
        type="button"
        class="hero-voyage-strip"
        :title="heroVoyageLabel"
        :aria-label="heroVoyageLabel"
        @click="handleHeroAction($event)"
      >
        <PixelSceneStrip
          variant="voyage"
          :progress="progress"
          :phase="activeTaskId ? (phase === 'break' ? 'break' : 'focus') : 'idle'"
          :is-dark="resolvedColorMode === 'dark'"
          :active="running"
          :height="28"
          frameless
        />
      </button>
    </section>

    <!-- Bento 2: 2-Column Live Telemetry (Messages + Radio) -->
    <div class="bento-grid" aria-label="首页快捷卡片">
      <button type="button" class="bento-tile bento-inbox" :class="{ 'has-unread': unreadCount > 0 }" @click="emit('openNotifications')">
        <div class="bento-tile-head">
          <span class="bento-kicker">
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" aria-hidden="true">
              <path d="M8 2.25a3.75 3.75 0 0 0-3.75 3.75v3.25L2.75 11.25h10.5l-1.5-2V6A3.75 3.75 0 0 0 8 2.25z" />
              <path d="M6.5 13.5h3" />
            </svg>
            <span>消息中枢</span>
          </span>
          <span v-if="unreadCount > 0" class="bento-pill accent">{{ unreadCount > 99 ? '99+' : unreadCount }} 未读</span>
          <span v-else class="bento-pill quiet">安静</span>
        </div>
        <div class="bento-tile-main">{{ inboxHeadline }}</div>
        <div class="bento-tile-sub">{{ inboxMeta }}</div>
      </button>

      <div
        class="bento-tile bento-radio"
        :class="{ 'is-playing': radioPlaying }"
        role="button"
        tabindex="0"
        @click="emit('openRadio')"
        @keydown.enter.prevent="emit('openRadio')"
        @keydown.space.prevent="emit('openRadio')"
      >
        <div class="bento-tile-head">
          <span class="bento-kicker">
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" aria-hidden="true">
              <path d="M6 11.75V4l7-1.25v7.5" />
              <path d="M3.5 11.75a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0" />
              <path d="M10 10.25a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0" />
            </svg>
            <span>专注电台</span>
          </span>
          <span v-if="radioPlaying" class="bento-eq" aria-hidden="true">
            <i /><i /><i />
          </span>
          <span v-else class="bento-pill quiet">待机</span>
        </div>
        <div class="bento-radio-row">
          <div class="bento-radio-copy">
            <div class="bento-tile-main">{{ currentStation?.name ?? '专注电台' }}</div>
            <div class="bento-tile-sub">{{ radioPlaying ? '白噪音播放中' : '点右侧直接播放' }}</div>
          </div>
          <button
            type="button"
            class="bento-radio-toggle"
            :class="{ playing: radioPlaying }"
            :aria-label="radioPlaying ? '暂停电台' : '播放电台'"
            :title="radioPlaying ? '暂停电台' : '播放电台'"
            @click.stop="handleToggleRadio($event)"
          >
            <svg v-if="radioPlaying" width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" />
            </svg>
            <svg v-else width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M7.5 4.8v14.4L19.5 12z" />
            </svg>
          </button>
        </div>
      </div>
    </div>

    <!-- Bento 3: Core Focus Queue + Docked Quick Capture -->
    <section class="focus-zone" aria-label="核心专注队列">
      <div class="zone-header-row">
        <div class="zone-header">核心专注</div>
        <button type="button" class="zone-link" @click="emit('openTodo')">全部待办 ›</button>
      </div>

      <div class="focus-container">
        <!-- 快速专注运行态 -->
        <div
          v-if="quickActive"
          class="focus-task-item is-running"
          :style="{ '--active-color': phase === 'break' ? 'var(--break-color)' : 'var(--focus-color)' }"
        >
          <div class="task-row">
            <span class="running-dot" :class="{ paused: !running }" aria-hidden="true"></span>
            <span class="task-title running-title">{{ phase === 'break' ? '休息中' : '快速专注' }}</span>
            <span class="task-timer"><StatNumber :value="displayTime" :size="16" inline /></span>
            <button class="queue-btn" @click="running ? pause() : resume()" :title="running ? '暂停' : '继续'">
              {{ running ? '暂停' : '继续' }}
            </button>
            <button class="queue-btn subtle" @click="abandon()" title="停止">停止</button>
          </div>
        </div>

        <Transition name="pixel-vanish" @before-leave="el => triggerPixelDissolveAtElement(el, 'accent')">
          <div v-if="recentTasks.length === 0 && !quickActive" class="focus-empty">
            <span class="focus-empty-pip" aria-hidden="true"></span>
            <span class="focus-empty-text">暂无核心任务 · 输入后 <kbd class="focus-kbd">Shift+Enter</kbd> 直接专注</span>
          </div>
        </Transition>

        <TransitionGroup
          name="task-complete"
          tag="div"
          class="focus-task-list"
        >
          <div
            v-for="task in recentTasks"
            :key="task.id"
            class="focus-task-item"
            :class="{ 'is-running': activeTaskId === task.id }"
            :style="activeTaskId === task.id ? { '--active-color': phase === 'break' ? 'var(--break-color)' : 'var(--focus-color)' } : undefined"
          >
            <div class="task-row">
              <span v-if="activeTaskId === task.id" class="running-dot" :class="{ paused: !running }" aria-hidden="true"></span>
              <button
                v-else
                class="check-circle"
                @click="handleDoneTask(task.id, $event)"
                title="完成"
                aria-label="完成"
                @animationend.self="delete ($event.currentTarget as HTMLButtonElement).dataset.completing"
                @animationcancel.self="delete ($event.currentTarget as HTMLButtonElement).dataset.completing"
              >
                <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">
                  <polyline points="3 8.5 6.5 12 13 4.5" />
                </svg>
              </button>

              <span
                class="task-title"
                :class="{ 'running-title': activeTaskId === task.id }"
                @mouseenter="startScroll(task.id, $event.currentTarget)"
                @mouseleave="stopScroll(task.id)"
              >
                <span class="task-title-text">{{ task.title }}</span>
              </span>

              <span v-if="task.groupId" class="task-group-badge">
                <span class="group-dot-sm" :style="{ backgroundColor: getCategoryColor(groups.find(g => g.id === task.groupId)?.color ?? 'yellow').icon }"></span>
                {{ groups.find(g => g.id === task.groupId)?.name ?? '' }}
              </span>

              <template v-if="activeTaskId === task.id">
                <span class="task-timer"><StatNumber :value="displayTime" :size="16" inline /></span>
                <button class="queue-btn icon-only" @click="handleStartTask(task, $event)" :title="running ? '暂停' : '继续'" :aria-label="running ? '暂停' : '继续'">
                  <svg v-if="running" width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" />
                  </svg>
                  <svg v-else width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M7.5 4.8v14.4L19.5 12z" />
                  </svg>
                </button>
                <button
                  class="queue-btn icon-only done"
                  @click="handleDoneTask(task.id, $event)"
                  title="完成"
                  aria-label="完成"
                  @animationend.self="delete ($event.currentTarget as HTMLButtonElement).dataset.completing"
                  @animationcancel.self="delete ($event.currentTarget as HTMLButtonElement).dataset.completing"
                >
                  <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">
                    <polyline points="3 8.5 6.5 12 13 4.5" />
                  </svg>
                </button>
                <button class="queue-btn icon-only subtle" @click="abandon()" title="停止" aria-label="停止">
                  <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                    <rect x="3.5" y="3.5" width="9" height="9" rx="1" />
                  </svg>
                </button>
              </template>
              <template v-else>
                <span v-if="task.pomodoroCount > 0" class="pomo-count">
                  <span class="pomo-dot" aria-hidden="true"></span>{{ task.pomodoroCount }}
                </span>
                <button class="start-btn" @click="handleStartTask(task, $event)" title="开始" aria-label="开始">
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M7.5 4.8v14.4L19.5 12z" />
                  </svg>
                </button>
              </template>
            </div>
          </div>
        </TransitionGroup>

        <!-- Docked Quick Capture -->
        <div class="quick-add-dock">
          <div class="quick-add-search">
            <svg class="search-icon" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square" aria-hidden="true">
              <path d="M8 3v10M3 8h10" />
            </svg>
            <input
              ref="quickAddRef"
              v-model="newTitle"
              class="quick-add-field-input"
              placeholder="添加任务 · Enter 保存"
              title="Enter 保存，Shift+Enter 直接开始"
              @keydown="handleInput"
            />
          </div>
          <button
            class="quick-add-btn"
            :disabled="!!activeTaskId"
            :title="`无需任务，直接开始 ${settings.focusDuration} 分钟专注`"
            @click="startQuick"
          >
            <svg class="btn-icon" width="9" height="9" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M7.5 4.8v14.4L19.5 12z" />
            </svg>
            <span>{{ settings.focusDuration }}′</span>
          </button>
        </div>
      </div>
    </section>

    <!-- Bento 4: Compact Today's Pulse & Workspace Shortcuts -->
    <div class="bento-mini-grid" aria-label="今日速览">
      <button type="button" class="bento-mini bento-stats-mini" @click="emit('openStats')">
        <span class="mini-label">今日专注</span>
        <span class="mini-metrics">
          <StatNumber :value="todayStat.focusMinutes" unit="m" :size="16" inline />
          <span class="mini-sep" aria-hidden="true">·</span>
          <span class="mini-pomo">{{ todayStat.pomodoros }} 番茄</span>
        </span>
      </button>

      <div class="bento-mini bento-workspace-mini">
        <button type="button" class="mini-half" @click="emit('openTodo')">
          <span class="mini-label">待办</span>
          <span class="mini-num">{{ pendingTodoCount }}</span>
        </button>
        <span class="mini-divider" aria-hidden="true" />
        <button type="button" class="mini-half" @click="emit('openMemos')">
          <span class="mini-label">备忘</span>
          <span class="mini-num">{{ totalMemoCount }}</span>
        </button>
        <span class="mini-divider" aria-hidden="true" />
        <button type="button" class="mini-half" @click="emit('openClipboard')">
          <span class="mini-label">剪贴板</span>
          <span class="mini-num">{{ totalClipboardCount }}</span>
        </button>
      </div>
    </div>

    <!-- Bento 5: Pinned Quick Counters (only shown when user pins counters, or compact jump) -->
    <section v-if="pinnedCounters.length > 0" class="bento-counters" aria-label="快捷积累计数">
      <div class="zone-header-row">
        <div class="zone-header">积累打卡</div>
        <button type="button" class="zone-link" @click="emit('openCounters')">管理 ›</button>
      </div>
      <div class="counter-chip-grid">
        <button
          v-for="c in pinnedCounters"
          :key="c.id"
          type="button"
          class="counter-chip"
          :title="`点击 +1（今日 ${currentTodayCount(c)}${c.dailyGoal ? `/${c.dailyGoal}` : ''} · 累计 ${c.total} ${c.unit}）`"
          @click="triggerPixelBurstFromEvent($event, 'accent', 5); incrementCounter(c.id)"
        >
          <span class="counter-chip-name">{{ c.name }}</span>
          <span class="counter-chip-meta">
            <span class="counter-chip-total">{{ c.total }}</span>
            <span class="counter-chip-plus">+1</span>
          </span>
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
@reference "../styles.css";

.home-page {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
  gap: 10px;
  padding: 10px var(--bento-inset) 16px;
  overflow-y: auto;
  scrollbar-gutter: stable both-edges;
  overscroll-behavior: contain;
  background: transparent;
  color: var(--v2-ink);
  font-family: var(--font-ui);
}

.home-page > * {
  flex-shrink: 0;
}

.home-page::-webkit-scrollbar {
  width: 4px;
}
.home-page::-webkit-scrollbar-track {
  background: transparent;
}
.home-page::-webkit-scrollbar-thumb {
  background: var(--ui-hover);
  border-radius: 2px;
}

/* ===== Bento 1: Focus Hero × Live Companion ===== */
.focus-hero {
  position: relative;
  flex-shrink: 0;
  padding: 13px var(--bento-inset) 12px;
  border-radius: 15px;
  border: 1px solid var(--v2-line-soft);
  background:
    radial-gradient(ellipse at 92% 10%, var(--v2-glow), transparent 64%),
    var(--v2-surface);
  box-shadow:
    inset 0 1px 0 var(--v2-specular),
    0 6px 16px var(--v2-shadow);
  color: var(--v2-ink);
  transition: background 420ms ease, border-color 360ms ease, box-shadow 360ms ease;
}

.focus-hero::before,
.focus-hero::after {
  content: '';
  position: absolute;
  width: 8px;
  height: 8px;
  pointer-events: none;
  opacity: 0;
  transition: opacity 220ms steps(3, end), border-color 240ms ease;
}

.focus-hero::before {
  top: 7px;
  left: 7px;
  border-top: 2px solid var(--v2-accent);
  border-left: 2px solid var(--v2-accent);
}

.focus-hero::after {
  right: 7px;
  bottom: 7px;
  border-right: 2px solid var(--v2-accent);
  border-bottom: 2px solid var(--v2-accent);
}

.focus-hero.is-running::before,
.focus-hero.is-running::after {
  opacity: 0.72;
}

.focus-hero.is-break::before,
.focus-hero.is-break::after {
  border-color: var(--v2-break);
}

.focus-hero.is-break .pixel-status,
.focus-hero.is-break .pixel-progress i.filled {
  background-color: var(--v2-break);
}

.focus-hero.is-break .primary-action {
  --btn-fill: var(--v2-break);
}

.focus-hero.is-break .hero-clock {
  color: var(--v2-break);
}

.hero-top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.hero-eyebrow {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--v2-secondary);
  font-size: 11px;
  min-width: 0;
  flex: 1;
}

.hero-subtask {
  color: var(--v2-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pixel-status {
  width: 7px;
  height: 7px;
  flex-shrink: 0;
  background: var(--v2-accent);
  border-radius: 1px;
  transition: transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 220ms ease;
}

.focus-hero.is-running .pixel-status {
  animation: pixel-heartbeat 1.8s steps(2, end) infinite;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--v2-accent) 26%, transparent);
}

.focus-hero.is-break.is-running .pixel-status {
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--v2-break) 28%, transparent);
}

@keyframes pixel-heartbeat {
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.22); opacity: 0.72; }
}

.hero-companion-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px 3px 5px;
  border-radius: 9px;
  border: 1px solid var(--v2-line-soft);
  background: var(--ui-well);
  color: var(--v2-ink);
  font-size: 10.5px;
  font-family: inherit;
  cursor: pointer;
  flex-shrink: 0;
  max-width: 58%;
  transition: background-color 150ms ease, border-color 150ms ease;
}

.hero-companion-pill:hover {
  background: var(--ui-hover);
  border-color: color-mix(in srgb, var(--v2-accent) 32%, var(--v2-line));
}

.companion-sprite-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.companion-sprite {
  display: block;
  width: 17px;
  height: 17px;
  flex-shrink: 0;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
  animation: home-companion-breath 2.8s steps(2, end) infinite;
}

.hero-companion-pill.is-reacting .companion-sprite {
  animation: home-companion-hop 0.42s steps(2, end) 2;
}

.hero-companion-pill:hover .companion-sprite {
  animation: none;
  transform: translateY(-1px);
}

@keyframes home-companion-breath {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-1px); }
}

@keyframes home-companion-hop {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-3px); }
}

.companion-name {
  font-weight: 600;
  color: var(--v2-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.companion-meter {
  color: var(--v2-accent);
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  flex-shrink: 0;
}

.focus-hero h1 {
  margin: 7px 0 9px;
  color: var(--v2-ink);
  font-size: 15.5px;
  font-weight: 620;
  line-height: 1.3;
  letter-spacing: -0.2px;
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 1;
  overflow: hidden;
}

.hero-clock {
  display: flex;
  justify-content: center;
  align-items: baseline;
  margin-bottom: 6px;
  color: var(--v2-ink);
}

.hero-time {
  font-size: 36px;
  font-weight: 620;
  line-height: 1.06;
  letter-spacing: -0.025em;
  color: var(--v2-ink);
}

.focus-hero.is-running .hero-time {
  color: var(--v2-accent);
}

.focus-hero.is-break .hero-time {
  color: var(--v2-break);
}

.hero-tomatoes {
  display: flex;
  justify-content: center;
  margin-bottom: 10px;
}

.bayer-progress {
  margin: 0 0 8px;
}

.bayer-progress-track {
  position: relative;
  height: 7px;
  width: 100%;
  border-radius: 999px;
  overflow: hidden;
  background: color-mix(in srgb, var(--v2-ink) 7%, transparent);
  border: 1px solid var(--v2-line-soft);
}

.bayer-progress-bar {
  height: 100%;
  min-width: 0;
  border-radius: 999px;
  background-color: var(--v2-accent);
  transition: width 360ms var(--pulse-ease-out, cubic-bezier(0.23, 1, 0.32, 1));
}

.focus-hero.is-break .bayer-progress-bar {
  background-color: var(--v2-break);
}

.pixel-progress i {
  width: 4px;
  height: 4px;
  border-radius: 1px;
  background: var(--v2-line);
  transition: background 360ms ease, transform 280ms cubic-bezier(0.22, 1, 0.36, 1);
}

.pixel-progress i.filled {
  background: var(--v2-accent);
  box-shadow: inset 0 1px 0 color-mix(in srgb, #fff 24%, transparent);
}

.focus-hero.is-running .pixel-progress i.is-head {
  background: var(--v2-accent);
  animation: pixel-cursor-blink 1.05s steps(2, end) infinite;
}

.focus-hero.is-break.is-running .pixel-progress i.is-head {
  background: var(--v2-break);
}

@keyframes pixel-cursor-blink {
  0%, 100% { opacity: 0.95; }
  50% { opacity: 0.18; }
}

.hero-meta {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 9px;
  color: var(--v2-secondary);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.hero-actions {
  display: flex;
  gap: 7px;
}

.hero-voyage-strip {
  display: block;
  width: calc(100% + 2 * var(--bento-inset));
  margin-block: 10px -12px;
  margin-inline: calc(-1 * var(--bento-inset));
  height: 28px;
  padding: 0;
  border: 0;
  border-top: 1px solid var(--v2-line-soft);
  border-radius: 0 0 14px 14px;
  background: transparent;
  overflow: hidden;
  cursor: pointer;
  transition: filter 160ms ease;
}

.hero-voyage-strip:hover {
  filter: brightness(1.04);
}

.hero-actions button {
  min-height: 32px;
  padding: 5px 11px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: var(--ui-well);
  color: var(--v2-secondary);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  transition: background 200ms ease, color 180ms ease, filter 180ms ease, border-color 180ms ease, transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

.hero-actions .primary-action {
  --btn-fill: var(--v2-accent);
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  border-radius: 8px;
  border-color: color-mix(in srgb, #000 16%, var(--btn-fill));
  background-color: var(--btn-fill);
  background-image: var(--pixel-dither-coarse);
  box-shadow: var(--pixel-bevel);
  color: var(--v2-on-accent);
  font-weight: 600;
  letter-spacing: 0.02em;
}

.hero-actions .primary-action:hover {
  filter: brightness(1.05);
}

.hero-actions .primary-action:active:not(:disabled) {
  box-shadow: var(--pixel-bevel-pressed);
}

.px-btn-icon {
  display: block;
  flex-shrink: 0;
  image-rendering: pixelated;
}

.hero-actions .quiet-action {
  border-color: var(--v2-line);
  background: var(--v2-surface);
  box-shadow: var(--pixel-keycap);
}

.hero-actions .quiet-action:hover {
  background: var(--ui-hover);
  border-color: color-mix(in srgb, var(--v2-accent) 30%, var(--v2-line));
  color: var(--v2-ink);
}

/* ===== Bento 2: 2-Column Live Telemetry ===== */
.bento-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  flex-shrink: 0;
}

.bento-tile {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
  padding: 10px var(--bento-inset);
  border-radius: 13px;
  border: 1px solid var(--card-border);
  background: var(--card-bg);
  box-shadow: var(--card-hairline);
  color: var(--v2-ink);
  text-align: left;
  font-family: inherit;
  cursor: pointer;
  transition: border-color 180ms ease, background-color 180ms ease, transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

.bento-tile:hover {
  border-color: color-mix(in srgb, var(--v2-accent) 26%, var(--v2-line));
}

.bento-tile.has-unread,
.bento-tile.is-playing {
  background:
    radial-gradient(ellipse at 92% 8%, var(--v2-glow), transparent 68%),
    var(--v2-surface);
  border-color: color-mix(in srgb, var(--v2-accent) 24%, var(--v2-line));
}

.bento-tile-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
}

.bento-kicker {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 600;
  color: var(--v2-secondary);
  white-space: nowrap;
}

.bento-kicker svg {
  color: var(--v2-accent);
  flex-shrink: 0;
}

.bento-pill {
  padding: 1px 6px;
  border-radius: 5px;
  font-size: 10px;
  font-weight: 600;
  line-height: 1.45;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.bento-pill.accent {
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
}

.bento-pill.quiet {
  background: var(--ui-well);
  color: var(--v2-muted);
}

.bento-tile-main {
  font-size: 12px;
  font-weight: 600;
  color: var(--v2-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.35;
}

.bento-tile-sub {
  font-size: 10.5px;
  color: var(--v2-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.3;
}

.bento-radio-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.bento-radio-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.bento-radio-toggle {
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  border-radius: 8px;
  border: 1px solid var(--v2-line);
  background: var(--ui-well);
  color: var(--v2-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 160ms ease, border-color 160ms ease, color 160ms ease;
}

.bento-radio-toggle:hover {
  background: var(--ui-hover);
  border-color: color-mix(in srgb, var(--v2-accent) 34%, var(--v2-line));
  color: var(--v2-ink);
}

.bento-radio-toggle.playing {
  background: var(--v2-accent-soft);
  border-color: color-mix(in srgb, var(--v2-accent) 38%, transparent);
  color: var(--v2-accent);
}

.bento-eq {
  display: inline-flex;
  align-items: flex-end;
  gap: 2px;
  height: 11px;
}

.bento-eq i {
  display: block;
  width: 3px;
  height: 11px;
  background: var(--v2-accent);
  animation: bento-eq-bounce 1.05s steps(2, end) infinite;
}

.bento-eq i:nth-child(2) {
  animation-delay: -0.32s;
}

.bento-eq i:nth-child(3) {
  animation-delay: -0.64s;
}

@keyframes bento-eq-bounce {
  0%, 100% { clip-path: inset(60% 0 0); }
  50% { clip-path: inset(0); }
}

/* ===== Bento 3: Focus Queue + Quick Capture ===== */
.focus-zone {
  flex-shrink: 0;
}

.zone-header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
  padding-inline: var(--bento-content-inset);
}

.zone-header {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 650;
  color: var(--v2-secondary);
  margin-bottom: 0;
}

.zone-header::before {
  content: '';
  width: 5px;
  height: 5px;
  border-radius: 1px;
  background: var(--v2-accent);
  opacity: 0.8;
  flex-shrink: 0;
}

.zone-link {
  border: 0;
  background: transparent;
  padding: 2px 4px;
  border-radius: 5px;
  color: var(--v2-muted);
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 500;
  cursor: pointer;
  transition: color 140ms ease, background-color 140ms ease;
}

.zone-link:hover {
  color: var(--v2-accent);
  background: var(--ui-hover);
}

.focus-container {
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  border-radius: 13px;
  box-shadow: var(--card-hairline);
  padding: 6px var(--bento-inset);
  display: flex;
  flex-direction: column;
  gap: 5px;
  overflow: hidden;
}

.focus-empty {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 9px;
  border-radius: 9px;
  background: var(--ui-well);
  border: 1px dashed var(--v2-line);
}

.focus-empty-pip {
  width: 6px;
  height: 6px;
  border-radius: 1px;
  background: var(--v2-muted);
  opacity: 0.55;
  flex-shrink: 0;
}

.focus-empty-text {
  font-size: 11px;
  color: var(--v2-secondary);
  line-height: 1.45;
}

.focus-kbd {
  display: inline-block;
  padding: 0 4px;
  margin: 0 1px;
  border-radius: 4px;
  border: 1px solid var(--v2-line);
  background: var(--v2-surface);
  font-family: var(--font-mono);
  font-size: 9.5px;
  color: var(--v2-ink);
}

.pixel-vanish-leave-active {
  transition: opacity 150ms steps(3, end), max-height 180ms steps(4, end), padding 180ms steps(4, end);
  max-height: 80px;
  overflow: hidden;
}

.pixel-vanish-leave-to {
  opacity: 0;
  max-height: 0;
  padding-top: 0;
  padding-bottom: 0;
  border-width: 0;
}

.focus-task-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.focus-task-list:empty {
  display: none;
}

.focus-task-item {
  padding: 6px 8px;
  border-radius: 9px;
  background: var(--ui-well);
  border: 1px solid transparent;
  transition: background 160ms ease, border-color 160ms ease;
}

.focus-task-item:hover {
  border-color: color-mix(in srgb, var(--v2-accent) 24%, var(--v2-line));
}

.focus-task-item.is-running {
  background: color-mix(in srgb, var(--active-color) 10%, var(--v2-surface));
  border-color: color-mix(in srgb, var(--active-color) 47%, var(--v2-line));
  box-shadow: var(--active-edge-highlight);
}

.task-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 24px;
  --task-check-size: 15px;
}

.running-dot {
  width: 7px;
  height: 7px;
  margin-inline: calc((var(--task-check-size) - 7px) / 2);
  border-radius: 1px;
  background: var(--active-color);
  flex-shrink: 0;
  animation: pixel-heartbeat 1.8s steps(2, end) infinite;
}

.running-dot.paused {
  opacity: 0.45;
  animation: none;
}

.check-circle {
  display: grid;
  place-items: center;
  padding: 0;
  color: var(--v2-accent);
  width: var(--task-check-size);
  height: var(--task-check-size);
  border-radius: 4px;
  border: 1px solid var(--v2-muted);
  background: var(--v2-surface);
  box-shadow: var(--pixel-keycap);
  cursor: pointer;
  flex-shrink: 0;
  transition: border-color 140ms ease, background 140ms ease, transform 120ms ease;
}

.check-circle:not([data-completing]) > svg {
  visibility: hidden;
}

.check-circle:hover {
  border-color: var(--v2-accent);
  background: var(--v2-accent-soft);
}

.check-circle[data-completing],
.queue-btn.done[data-completing] {
  border-color: var(--active-fill-border);
  background: var(--v2-accent);
  color: var(--v2-on-accent);
  box-shadow: var(--active-fill-highlight);
}

.task-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-size: 12px;
  line-height: 1.35;
  color: var(--v2-ink);
}

.task-title-text {
  display: block;
  line-height: inherit;
  white-space: nowrap;
}

.running-title {
  font-weight: 600;
}

.task-timer {
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--active-color);
  flex-shrink: 0;
}

.queue-btn {
  height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--v2-line);
  background: var(--v2-surface);
  box-shadow: var(--pixel-keycap);
  color: var(--v2-ink);
  font-size: 11px;
  font-family: inherit;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 140ms ease, border-color 140ms ease, transform 120ms ease;
}

.queue-btn.icon-only {
  width: 24px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
}

.queue-btn:hover {
  background: var(--ui-hover);
  border-color: var(--v2-accent);
}

.queue-btn.done {
  color: var(--v2-break);
  border-color: color-mix(in srgb, var(--v2-break) 35%, transparent);
}

.queue-btn.subtle {
  color: var(--v2-muted);
}

.pomo-count {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  color: var(--v2-muted);
  flex-shrink: 0;
}

.pomo-dot {
  width: 4px;
  height: 4px;
  border-radius: 1px;
  background: var(--v2-accent);
}

.start-btn {
  width: 24px;
  height: 24px;
  padding: 0;
  border-radius: 6px;
  border: 1px solid color-mix(in srgb, var(--v2-accent) 28%, transparent);
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
  font-size: 10px;
  cursor: pointer;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 140ms ease, color 140ms ease, transform 120ms ease;
}

.start-btn:hover {
  background-color: var(--v2-accent);
  background-image: var(--pixel-dither);
  border-color: color-mix(in srgb, #000 16%, var(--v2-accent));
  box-shadow: var(--pixel-bevel-sm);
  color: var(--v2-on-accent);
}

.task-group-badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 10px;
  color: var(--v2-muted);
  background: var(--ui-well);
  padding: 1px 6px;
  border-radius: 4px;
  flex-shrink: 0;
}

.group-dot-sm {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}

/* Docked Quick Capture inside Core Focus Bento */
.quick-add-dock {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-top: 5px;
  margin-top: 1px;
  border-top: 1px solid var(--v2-line-soft);
}

.quick-add-search {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 7px;
  height: 32px;
  padding: 0 9px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
  border-radius: 8px;
  transition: border-color 140ms ease, background-color 140ms ease;
}

.quick-add-search:focus-within {
  border-color: color-mix(in srgb, var(--v2-accent) 48%, transparent);
  background: var(--v2-popover);
}

.quick-add-search .search-icon {
  flex-shrink: 0;
  color: var(--v2-muted);
}

.quick-add-field-input {
  flex: 1 1 0;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--v2-ink);
  font-size: 11.5px;
  font-family: inherit;
}

.quick-add-field-input::placeholder {
  color: var(--v2-muted);
}

.quick-add-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  flex-shrink: 0;
  height: 32px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--v2-accent) 28%, transparent);
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  font-family: inherit;
  cursor: pointer;
  transition: background 140ms ease, color 140ms ease, opacity 140ms ease, transform 120ms ease;
}

.quick-add-btn:hover:not(:disabled) {
  background-color: var(--v2-accent);
  background-image: var(--pixel-dither);
  border-color: color-mix(in srgb, #000 16%, var(--v2-accent));
  box-shadow: var(--pixel-bevel-sm);
  color: var(--v2-on-accent);
}

.quick-add-btn:disabled {
  opacity: 0.4;
  cursor: default;
}

/* ===== Bento 4: Compact Today's Pulse ===== */
.bento-mini-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  flex-shrink: 0;
}

.bento-mini {
  min-width: 0;
  border-radius: 13px;
  border: 1px solid var(--card-border);
  background: var(--card-bg);
  box-shadow: var(--card-hairline);
  color: var(--v2-ink);
  font-family: inherit;
}

.bento-stats-mini {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 5px;
  padding: 9px var(--bento-inset);
  text-align: left;
  cursor: pointer;
  transition: border-color 160ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.bento-stats-mini:hover {
  border-color: color-mix(in srgb, var(--v2-accent) 26%, var(--v2-line));
}

.bento-stats-mini .mini-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 650;
  color: var(--v2-secondary);
}

.bento-stats-mini .mini-label::before {
  content: '';
  width: 5px;
  height: 5px;
  border-radius: 1px;
  background: var(--v2-accent);
  opacity: 0.8;
  flex-shrink: 0;
}

.mini-label {
  font-size: 10.5px;
  font-weight: 500;
  color: var(--v2-muted);
  line-height: 1.2;
}

.mini-metrics {
  display: inline-flex;
  align-items: baseline;
  align-self: flex-start;
  gap: 5px;
  padding: 5px 9px;
  border-radius: 8px;
  background: var(--ui-well);
  color: var(--v2-ink);
  font-variant-numeric: tabular-nums;
}

.mini-sep {
  color: var(--v2-muted);
  font-size: 10px;
}

.mini-pomo {
  font-size: 11px;
  font-weight: 600;
  color: var(--v2-secondary);
}

.bento-workspace-mini {
  display: flex;
  align-items: stretch;
  overflow: hidden;
}

.mini-half {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 8px 6px;
  border: 0;
  background: transparent;
  color: var(--v2-ink);
  font-family: inherit;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease;
}

.mini-half:hover {
  background: var(--ui-hover);
  box-shadow: var(--card-hairline);
}

.mini-half:hover .mini-num {
  color: var(--v2-accent);
}

.mini-num {
  font-size: 15px;
  font-weight: 700;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  color: var(--v2-ink);
}

.mini-divider {
  width: 1px;
  align-self: stretch;
  margin: 8px 0;
  background: var(--v2-line-soft);
}

.bento-counters {
  flex-shrink: 0;
}

.counter-chip-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.counter-chip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
  padding: 7px var(--bento-inset);
  border-radius: 10px;
  border: 1px solid var(--card-border);
  background: var(--card-bg);
  box-shadow: var(--card-hairline);
  color: var(--v2-ink);
  font-family: inherit;
  cursor: pointer;
}

.counter-chip-name {
  font-size: 11.5px;
  font-weight: 550;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.counter-chip-meta {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.counter-chip-total {
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--v2-secondary);
}

.counter-chip-plus {
  padding: 1px 5px;
  border-radius: 5px;
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
  font-size: 10px;
  font-weight: 700;
}

@media (max-width: 399px) {
  .hero-time {
    font-size: 32px;
  }
}

@media (max-width: 349px) {
  .focus-hero {
    padding-block: 12px 10px;
  }

  .hero-voyage-strip {
    margin-block: 8px -10px;
  }

  .hero-time {
    font-size: 28px;
  }

  .hero-meta {
    flex-wrap: wrap;
  }

  .task-timer {
    display: none;
  }

  .bento-grid,
  .bento-mini-grid {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pixel-vanish-leave-active {
    transition: none;
  }

  .companion-sprite,
  .running-dot,
  .bento-eq i {
    animation: none;
  }
}
</style>
