/**
 * useTimerBridge — panel 窗口专用
 * 计时器逻辑在此运行，关键状态变化时广播状态到灵动岛窗口，并在专注完成时累计统计与伙伴陪伴时长。
 */
import { emit, emitTo, listen } from '@tauri-apps/api/event'
import { watch } from 'vue'
import { useTimer, type TimerPhase, type NotificationType } from './useTimer'
import { useTasks } from './useTasks'
import { useDailyStats } from './useDailyStats'
import { useAchievements } from './useAchievements'
import { useSettings } from './useSettings'
import { useCompanion } from './useCompanion'
import {
  flushFocusMissedSummary,
  resetActiveFocusMissedSession,
} from './useNotifications'

export interface IslandQuickTask {
  id: string
  title: string
  priority: number
  pomodoros: number
  estimatedPomodoros?: number
}

export interface TimerStatePayload {
  phase: TimerPhase
  remaining: number
  totalDuration: number
  running: boolean
  activeTaskId: string | null
  activeTaskTitle: string | null
  activeSubtaskId: string | null
  activeSubtaskTitle: string | null
  nextTaskTitle?: string | null
  quickTasks?: IslandQuickTask[]
  todayPomodoros?: number
  todayFocusMinutes?: number
  syncedAt: number
}

let bridgeStarted = false

export function useTimerBridge() {
  const timer = useTimer()
  const { tasks, incrementPomodoro, incrementSubtaskPomodoro, toggleComplete, touchTask } = useTasks()
  const { todayStat, recordPomodoro, recordFocusMinutes } = useDailyStats()
  const { recordPomodoro: recordAchievementPomodoro, recordEarlyBird, recordNightOwl } = useAchievements()
  const { settings } = useSettings()
  const { selectedId: selectedCompanionId, recordCompanionMinutes, installCompanionSyncResponder } = useCompanion()
  let lastPayloadKey = ''
  let sessionCompanionId: string | null = null

  function resolveQuickTasks(): IslandQuickTask[] {
    const active = tasks.value.filter(t => !t.completed)
    const prioritized = [...active].sort((a, b) => {
      const aCore = a.priority > 0 ? a.priority : 99
      const bCore = b.priority > 0 ? b.priority : 99
      if (aCore !== bCore) return aCore - bCore
      return (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
    })
    return prioritized.slice(0, 3).map(t => ({
      id: t.id,
      title: t.title,
      priority: t.priority,
      pomodoros: t.pomodoroCount ?? 0,
    }))
  }

  function buildPayload() {
    const quickTasks = resolveQuickTasks()
    return {
      phase: timer.phase.value,
      remaining: timer.remaining.value,
      totalDuration: timer.totalDuration.value,
      running: timer.running.value,
      activeTaskId: timer.activeTaskId.value,
      activeTaskTitle:
        timer.activeTaskTitle.value ??
        tasks.value.find(t => t.id === timer.activeTaskId.value)?.title ??
        null,
      activeSubtaskId: timer.activeSubtaskId.value,
      activeSubtaskTitle: timer.activeSubtaskTitle.value,
      nextTaskTitle: quickTasks[0]?.title ?? null,
      quickTasks,
      todayPomodoros: todayStat.value.pomodoros,
      todayFocusMinutes: todayStat.value.focusMinutes,
    }
  }

  function emitTimerState(force = false) {
    const payloadBase = buildPayload()
    const payloadKey = JSON.stringify(payloadBase)
    if (!force && payloadKey === lastPayloadKey) return
    lastPayloadKey = payloadKey
    const payload: TimerStatePayload = { ...payloadBase, syncedAt: Date.now() }
    emit('timer-state-update', payload)
  }

  function emitNotification(type: NotificationType) {
    emit('notification-show', type)
  }

  function startBridge() {
    if (bridgeStarted) return
    bridgeStarted = true
    installCompanionSyncResponder()

    let focusSessionActive = false

    // 专注开始时锁定该轮归属的伙伴，中途换伴不改记本轮进度；同时跟踪本轮静默期间错过的通知
    watch(
      () => [timer.running.value, timer.phase.value, timer.activeTaskId.value, timer.pendingNotification.value] as const,
      ([isRunning, currentPhase, taskId, pendingNotif]) => {
        if (isRunning && currentPhase === 'focus') {
          if (!focusSessionActive) {
            focusSessionActive = true
            resetActiveFocusMissedSession()
          }
          if (taskId) {
            sessionCompanionId ??= selectedCompanionId.value
          }
        } else if (
          focusSessionActive
          && (currentPhase !== 'focus' || (!isRunning && !taskId && !pendingNotif))
        ) {
          focusSessionActive = false
          const summary = flushFocusMissedSummary(false)
          void emitTo('main', 'focus-missed-ready', summary).catch(() => {})
        }
        if (!taskId) {
          sessionCompanionId = null
        }
      },
      { immediate: true },
    )

    timer.onFocusEndedCallback(({ taskId, focusedSeconds, completed }) => {
      // 提前停止 / 跳过进休息 / 切换任务时，只要真实专注满 1 分钟即计入当日专注时长与伙伴陪伴时长
      if (!completed && focusedSeconds >= 60) {
        const partialMinutes = Math.floor(focusedSeconds / 60)
        if (partialMinutes > 0) {
          recordFocusMinutes(partialMinutes)
          recordCompanionMinutes(sessionCompanionId ?? selectedCompanionId.value, partialMinutes)
          sessionCompanionId = null
          if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
            window.dispatchEvent(new CustomEvent('flowisle:partial-focus-recorded', {
              detail: { minutes: partialMinutes, taskId },
            }))
          }
        }
      }
    })

    timer.onPhaseDoneCallback((phase, taskId, focusedSeconds) => {
      if (phase === 'focus') {
        focusSessionActive = false
        const summary = flushFocusMissedSummary(true)
        void emitTo('main', 'focus-missed-ready', summary).catch(() => {})

        // 完整专注结束：无论是否绑定具体任务，均按实际专注时长计入统计与伙伴陪伴
        if (taskId && taskId !== 'quick-focus') {
          incrementPomodoro(taskId)
          if (timer.activeSubtaskId.value) {
            incrementSubtaskPomodoro(taskId, timer.activeSubtaskId.value)
          }
        }
        const focusMinutes = focusedSeconds >= 60
          ? Math.max(1, Math.round(focusedSeconds / 60))
          : settings.value.focusDuration
        recordPomodoro(focusMinutes)
        recordAchievementPomodoro()
        recordCompanionMinutes(sessionCompanionId ?? selectedCompanionId.value, focusMinutes)
        sessionCompanionId = null

        const startHour = timer.focusStartedAt.value === null
          ? null
          : new Date(timer.focusStartedAt.value).getHours()
        if (startHour !== null) {
          if (startHour < 6) {
            recordEarlyBird()
          } else if (startHour >= 23) {
            recordNightOwl()
          }
        }
      }
    })

    // Broadcast notification state to island when pendingNotification changes
    watch(
      () => timer.pendingNotification.value,
      (notif) => {
        emitNotification(notif)
        emitTimerState(true)
      },
    )

    // Listen for notification actions from the island window
    listen<string>('notification-action', ({ payload }) => {
      if (payload === 'confirm') {
        timer.confirmNotification()
      } else if (payload === 'extend') {
        timer.extendNotification()
      } else if (payload === 'dismiss') {
        timer.dismissNotification()
      }
    }).catch(() => {})

    // 灵动岛一体形变微控条：无需打开大面板直接开始/暂停/继续/跳过专注
    listen<string>('island-timer-control', ({ payload }) => {
      if (payload === 'toggle') {
        if (timer.running.value) {
          timer.pause()
        } else if (timer.activeTaskId.value || timer.remaining.value < timer.totalDuration.value) {
          timer.resume()
        } else {
          const nextTask = tasks.value.find(t => !t.completed && t.priority > 0)
            ?? tasks.value.find(t => !t.completed)
          if (nextTask) {
            timer.start(nextTask.id, nextTask.title)
          } else {
            timer.start('quick-focus', '自由专注')
          }
        }
      } else if (payload === 'skip') {
        if (timer.phase.value === 'focus' && (timer.running.value || timer.activeTaskId.value)) {
          timer.skipToBreak()
        } else {
          timer.abandon()
        }
      }
    }).catch(() => {})

    // 右键微卡：直接启动指定待办或一键勾选完成
    listen<{ taskId?: string }>('island-start-task', ({ payload }) => {
      const id = (payload?.taskId ?? '').trim()
      if (!id) return
      const target = tasks.value.find(t => t.id === id && !t.completed)
      if (!target) return
      if (timer.activeTaskId.value === target.id && timer.running.value) {
        timer.pause()
      } else if (timer.activeTaskId.value === target.id && !timer.running.value) {
        timer.resume()
      } else {
        timer.start(target.id, target.title)
      }
    }).catch(() => {})

    listen<{ taskId?: string }>('island-complete-task', ({ payload }) => {
      const id = (payload?.taskId ?? '').trim()
      if (!id) return
      toggleComplete(id)
      if (timer.activeTaskId.value === id) {
        timer.abandon()
      }
    }).catch(() => {})

    // 即时同步关键状态（开始/暂停/跳过/任务切换/子任务切换/阶段切换）
    watch(
      () => [
        timer.phase.value,
        timer.running.value,
        timer.totalDuration.value,
        timer.activeTaskId.value,
        timer.activeTaskTitle.value,
        timer.activeSubtaskId.value,
        timer.activeSubtaskTitle.value,
      ],
      () => emitTimerState(),
      { immediate: true },
    )

    watch(
      () => timer.activeTaskId.value,
      (taskId) => {
        if (taskId) touchTask(taskId)
      },
    )

    // 任务列表、下一步核心任务、今日番茄与时长变化时同步到灵动岛实时微卡。
    watch(
      () => [
        tasks.value.find(t => t.id === timer.activeTaskId.value)?.title ?? null,
        JSON.stringify(resolveQuickTasks()),
        todayStat.value.pomodoros,
        todayStat.value.focusMinutes,
      ],
      () => emitTimerState(),
    )

    // 灵动岛窗口重启/晚启动时，允许主动请求一次当前快照。
    listen('timer-state-request', () => {
      emitTimerState(true)
      if (timer.pendingNotification.value) {
        emitNotification(timer.pendingNotification.value)
      }
    }).catch(() => {})
  }

  return { ...timer, startBridge }
}
