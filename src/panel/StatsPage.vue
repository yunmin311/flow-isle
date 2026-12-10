<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from 'vue'
import { useDailyStats } from '../composables/useDailyStats'
import { useAchievements, type Achievement } from '../composables/useAchievements'
import { useTasks, todayString, isRepeatActiveOn } from '../composables/useTasks'
import { useCompanion } from '../composables/useCompanion'
import { useCounters } from '../composables/useCounters'
import { useSettings } from '../composables/useSettings'
import { useTimerBridge } from '../composables/useTimerBridge'
import CompanionPanel from './CompanionPanel.vue'
import StatNumber from '../components/StatNumber.vue'
import IsometricHeatmap from '../components/IsometricHeatmap.vue'
import PixelHorizonBanner from '../components/PixelHorizonBanner.vue'
import PixelIcon from '../components/PixelIcon.vue'
import { triggerPixelBurstFromEvent, triggerPixelDissolveAtElement } from '../utils/pixelSpark'

type TimeRange = 'today' | 'week' | 'month' | 'all'
type SectionId = 'stats' | 'counters' | 'companions'

defineEmits<{ back: [] }>()

const { todayStat, weekStats, monthStats, allTimeStats, summarizeStats, getDateString, getMonthStats, dailyStats } = useDailyStats()
const {
  starAchievements,
  streakAchievements,
  specialAchievements,
  state,
  nextMilestone,
  achievementStarlightBonus,
} = useAchievements()
const { tasks } = useTasks()
const {
  statsSection,
  selectedCompanion,
  companionDisplayName,
  pinnedBadgeId,
  pinCompanionBadge,
} = useCompanion()
const {
  counters,
  totalAccumulatedCount,
  currentTodayCount,
  addCounter,
  incrementCounter,
  decrementCounter,
  togglePinCounter,
  removeCounter,
} = useCounters()

const timeRange = ref<TimeRange>('today')
const chartMode = ref<'trend' | 'heatmap' | 'isometric'>('trend')
const currentMonth = ref(new Date())
const heatExpanded = ref(false)
const selectedDate = ref<string | null>(getDateString())
const selectedBadge = ref<Achievement | null>(null)
const currentCompanionName = computed(() => companionDisplayName(selectedCompanion.value))
const currentPinnedId = computed(() => pinnedBadgeId(selectedCompanion.value.id))

function handleQuickPinFromStats(item: Achievement, event: MouseEvent) {
  if (item.unlockedAt === null) return
  const nextId = currentPinnedId.value === item.id ? null : item.id
  if (pinCompanionBadge(selectedCompanion.value.id, nextId)) {
    triggerPixelBurstFromEvent(event, nextId ? 'gold' : 'accent', nextId ? 9 : 5)
  }
}

// Counter creation state
const newCounterName = ref('')
const newCounterUnit = ref('次')
const unitPresets = ['次', '杯', '页', '组', '天']

function handleCreateCounter(event?: MouseEvent) {
  const name = newCounterName.value.trim()
  if (!name) return
  addCounter(name, newCounterUnit.value || '次', 0, true)
  newCounterName.value = ''
  triggerPixelBurstFromEvent(event, 'accent', 6)
}

function handleCounterKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter') {
    event.preventDefault()
    handleCreateCounter()
  }
}

watch(todayString, (next, prev) => {
  if (selectedDate.value === prev) selectedDate.value = next
})

const { settings, resolvedColorMode } = useSettings()
const { progress: timerProgress, running: timerRunning } = useTimerBridge()

const sectionOptions: { id: SectionId; label: string }[] = [
  { id: 'stats', label: '专注数据' },
  { id: 'counters', label: '累计打卡' },
  { id: 'companions', label: '伙伴相册' },
]

const visibleSectionOptions = computed(() =>
  sectionOptions.filter(o => o.id !== 'counters' || settings.value.enabledModules?.counters !== false),
)

watch(
  () => settings.value.enabledModules?.counters,
  (enabled) => {
    if (enabled === false && statsSection.value === 'counters') {
      statsSection.value = 'stats'
    }
  },
)

const timeRangeOptions: { value: TimeRange; label: string }[] = [
  { value: 'today', label: '今日' },
  { value: 'week', label: '本周' },
  { value: 'month', label: '本月' },
  { value: 'all', label: '全部' },
]

const sectionIndex = computed(() => Math.max(0, visibleSectionOptions.value.findIndex(o => o.id === statsSection.value)))
const sectionSlideDir = ref<1 | -1>(1)
const sectionGliding = ref(false)
let sectionGlideTimer: number | null = null

const sectionTransitionName = computed(() =>
  sectionSlideDir.value > 0 ? 'pixel-swap-next' : 'pixel-swap-prev',
)

watch(statsSection, (next, prev) => {
  if (next === prev) return
  const nextIdx = sectionOptions.findIndex(o => o.id === next)
  const prevIdx = sectionOptions.findIndex(o => o.id === prev)
  sectionSlideDir.value = nextIdx >= prevIdx ? 1 : -1
  sectionGliding.value = true
  if (sectionGlideTimer !== null) window.clearTimeout(sectionGlideTimer)
  sectionGlideTimer = window.setTimeout(() => {
    sectionGliding.value = false
    sectionGlideTimer = null
  }, 210)
})

onUnmounted(() => {
  if (sectionGlideTimer !== null) window.clearTimeout(sectionGlideTimer)
})

const currentStats = computed(() => {
  switch (timeRange.value) {
    case 'today':
      return todayStat.value
    case 'week':
      return summarizeStats(weekStats.value)
    case 'month':
      return summarizeStats(monthStats.value)
    case 'all':
      return allTimeStats.value
  }
})

const allAchievements = computed(() => [
  ...starAchievements.value,
  ...streakAchievements.value,
  ...specialAchievements.value,
])

const unlockedCount = computed(() => allAchievements.value.filter(a => a.unlockedAt !== null).length)

// 自动汇总任务累计完成/专注排行
const taskAccumulationList = computed(() =>
  tasks.value
    .map(t => {
      const doneCount = t.repeat === 'daily'
        ? (t.completionDates?.length ?? 0)
        : (t.completed ? 1 : 0)
      const score = t.pomodoroCount * 2 + doneCount * 3
      return {
        id: t.id,
        title: t.title,
        pomodoroCount: t.pomodoroCount,
        doneCount,
        isDaily: t.repeat === 'daily',
        score,
      }
    })
    .filter(item => item.pomodoroCount > 0 || item.doneCount > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8),
)

const formatDuration = (minutes: number) => {
  const safe = Math.max(0, Math.round(minutes))
  if (safe < 60) return `${safe}m`
  const hours = Math.floor(safe / 60)
  const mins = safe % 60
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`
}

const monthYear = computed(() => {
  const d = currentMonth.value
  return `${d.getFullYear()}年${d.getMonth() + 1}月`
})

const prevMonth = () => {
  currentMonth.value = new Date(currentMonth.value.getFullYear(), currentMonth.value.getMonth() - 1, 1)
}

const nextMonth = () => {
  currentMonth.value = new Date(currentMonth.value.getFullYear(), currentMonth.value.getMonth() + 1, 1)
}

const selectedMonthStats = computed(() => {
  const year = currentMonth.value.getFullYear()
  const month = currentMonth.value.getMonth()
  return getMonthStats(year, month)
})

const calendarDays = computed(() => {
  const year = currentMonth.value.getFullYear()
  const month = currentMonth.value.getMonth()
  const firstDay = new Date(year, month, 1)
  const lastDay = new Date(year, month + 1, 0)
  const startPadding = firstDay.getDay()
  const daysInMonth = lastDay.getDate()

  const days: { date: string; day: number; intensity: number; pomodoros: number; tasks: number }[] = []
  const monthStatsMap = new Map(selectedMonthStats.value.map(s => [s.date, s]))

  for (let i = 0; i < startPadding; i++) {
    days.push({ date: '', day: 0, intensity: 0, pomodoros: 0, tasks: 0 })
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    const stat = monthStatsMap.get(dateStr)
    const pomodoros = stat?.pomodoros ?? 0
    const focusMinutes = stat?.focusMinutes ?? 0
    let intensity = 0
    if (pomodoros >= 5 || focusMinutes >= 120) intensity = 3
    else if (pomodoros >= 3 || focusMinutes >= 50) intensity = 2
    else if (pomodoros >= 1 || focusMinutes >= 1) intensity = 1
    days.push({ date: dateStr, day: d, intensity, pomodoros, tasks: stat?.tasksCompleted ?? 0 })
  }

  return days
})

// --- Day detail & Rolling 7-day trend (kept compatible with test-stats-trend.mjs) ---
const allStatsMap = computed(() => new Map(dailyStats.value.map(s => [s.date, s])))

const selectedStat = computed(() => (selectedDate.value ? allStatsMap.value.get(selectedDate.value) : undefined))

const selectedDateLabel = computed(() => {
  if (!selectedDate.value) return ''
  const [y, m, d] = selectedDate.value.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  const wd = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][date.getDay()]
  return `${m}月${d}日 ${wd}`
})

const selectedCompletedTitles = computed(() => selectedStat.value?.completedTitles ?? [])

const dailyTasks = computed(() => tasks.value.filter(t => t.repeat === 'daily'))

const selectedScheduledTasks = computed(() => {
  const date = selectedDate.value
  if (!date) return []
  return [...dailyTasks.value]
    .filter(t => isRepeatActiveOn(t, date))
    .sort((a, b) => (a.repeatTime ?? '99:99').localeCompare(b.repeatTime ?? '99:99'))
    .map(t => ({
      id: t.id,
      title: t.title,
      time: t.repeatTime ?? '',
      done: (t.completionDates ?? []).includes(date),
    }))
})

function selectDay(day: { date: string; day: number }) {
  if (!day.day) return
  selectedDate.value = selectedDate.value === day.date ? null : day.date
}

function toggleBadge(item: Achievement, event?: MouseEvent) {
  selectedBadge.value = selectedBadge.value?.id === item.id ? null : item
  if (item.unlockedAt !== null && selectedBadge.value?.id === item.id) {
    triggerPixelBurstFromEvent(event, 'gold', 7)
  }
}

const weekDays = ['日', '一', '二', '三', '四', '五', '六']

const weekTrend = computed(() => {
  const now = new Date()
  const result: { day: string; pomodoros: number; minutes: number }[] = []
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now)
    d.setDate(d.getDate() - i)
    const dateStr = getDateString(d)
    const stats = allStatsMap.value.get(dateStr)
    result.push({
      day: weekDays[d.getDay()],
      pomodoros: stats?.pomodoros ?? 0,
      minutes: stats?.focusMinutes ?? 0,
    })
  }
  return result
})

const maxPomodoros = computed(() => Math.max(...weekTrend.value.map(d => d.pomodoros), 1))

function steppedBarHeight(pomodoros: number): string {
  if (pomodoros <= 0) return '4px'
  const raw = (pomodoros / maxPomodoros.value) * 76
  const quantized = Math.max(8, Math.round(raw / 4) * 4)
  return `${quantized}px`
}

// 2.5D Isometric Voxel Heatmap data (recent 84 days)
const isoHeatmapData = computed(() =>
  dailyStats.value.map(s => ({
    date: s.date,
    minutes: s.focusMinutes,
    pomodoros: s.pomodoros,
  })),
)

// Pixel Horizon Banner mountain ridge data (recent 30 days, oldest -> newest)
const horizonMinutes = computed(() => {
  const now = new Date()
  const arr: number[] = []
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now)
    d.setDate(d.getDate() - i)
    const key = getDateString(d)
    arr.push(allStatsMap.value.get(key)?.focusMinutes ?? 0)
  }
  return arr
})

function handleSelectIsoDate(date: string) {
  selectedDate.value = selectedDate.value === date ? null : date
}
</script>

<template>
  <div class="stats-page">
    <!-- Top 3-Segment Sliding Hub Switcher -->
    <div
      class="hub-tabs"
      role="tablist"
      aria-label="足迹板块"
      :style="{ '--seg-index': sectionIndex, '--seg-count': visibleSectionOptions.length, '--seg-dir': sectionSlideDir }"
    >
      <span class="hub-tab-thumb" :class="{ 'is-gliding': sectionGliding }" aria-hidden="true" />
      <button
        v-for="opt in visibleSectionOptions"
        :key="opt.id"
        type="button"
        role="tab"
        class="hub-tab-btn"
        :class="{ active: statsSection === opt.id }"
        :aria-selected="statsSection === opt.id"
        @click="statsSection = opt.id"
      >
        <span>{{ opt.label }}</span>
        <span v-if="opt.id === 'counters' && counters.length > 0" class="hub-tab-badge">{{ counters.length }}</span>
      </button>
    </div>

    <Transition :name="sectionTransitionName" mode="out-in">
      <!-- Tab 3: Companion Album -->
      <div v-if="statsSection === 'companions'" key="companions" class="hub-body companion-hub-body">
        <CompanionPanel />
      </div>

      <!-- Tab 2: Cumulative Counters & Task Tally -->
      <div v-else-if="statsSection === 'counters'" key="counters" class="hub-body">
        <!-- Summary + Quick Add Bento -->
        <section class="counter-hero-card">
          <div class="counter-hero-top">
            <div>
              <div class="bento-label">自由积累计数</div>
              <div class="counter-hero-sub">记录习惯、打卡与任意重复事项的总次数</div>
            </div>
            <div class="counter-hero-stat">
              <StatNumber :value="totalAccumulatedCount" :size="20" class="accent-num" />
              <span class="counter-hero-unit">总累计</span>
            </div>
          </div>

          <div class="counter-add-row">
            <input
              v-model="newCounterName"
              type="text"
              class="counter-add-input"
              placeholder="新增计数项（如：健身、背单词、喝水）"
              maxlength="28"
              @keydown="handleCounterKeydown"
            />
            <select v-model="newCounterUnit" class="counter-unit-select" aria-label="计数单位">
              <option v-for="u in unitPresets" :key="u" :value="u">{{ u }}</option>
            </select>
            <button
              type="button"
              class="counter-add-btn"
              :disabled="!newCounterName.trim()"
              @click="handleCreateCounter($event)"
            >
              添加
            </button>
          </div>
        </section>

        <!-- 2-Column Counter Grid -->
        <TransitionGroup
          v-if="counters.length > 0"
          name="counter-vanish"
          tag="div"
          class="counter-bento-grid"
          @before-leave="el => triggerPixelDissolveAtElement(el, 'accent')"
        >
          <article v-for="item in counters" :key="item.id" class="counter-card" :class="{ pinned: item.pinned }">
            <div class="counter-card-head">
              <span class="counter-name" :title="item.name">{{ item.name }}</span>
              <div class="counter-card-tools">
                <button
                  type="button"
                  class="counter-mini-btn"
                  :class="{ active: item.pinned }"
                  :title="item.pinned ? '已置顶到首页，点击取消' : '置顶到首页快捷打卡'"
                  @click="togglePinCounter(item.id)"
                >
                  {{ item.pinned ? '首页' : '置顶' }}
                </button>
                <button
                  type="button"
                  class="counter-mini-btn danger"
                  aria-label="删除计数项"
                  title="删除"
                  @click="removeCounter(item.id)"
                >
                  ×
                </button>
              </div>
            </div>

            <div class="counter-card-readout">
              <StatNumber :value="item.total" :size="22" class="counter-total-num" />
              <span class="counter-unit">{{ item.unit }}</span>
              <span class="counter-today-pill">今日 +{{ currentTodayCount(item) }}</span>
            </div>

            <div class="counter-card-actions">
              <button
                type="button"
                class="counter-step-btn undo"
                :disabled="item.total <= 0"
                title="撤销 -1"
                @click="decrementCounter(item.id)"
              >
                −1
              </button>
              <button
                type="button"
                class="counter-step-btn plus"
                @click="triggerPixelBurstFromEvent($event, 'accent', 6); incrementCounter(item.id, 1)"
              >
                +1 {{ item.unit }}
              </button>
            </div>
          </article>
        </TransitionGroup>

        <div v-else class="counter-empty">
          <p class="counter-empty-title">还没有自定义积累项</p>
          <p class="counter-empty-sub">添加后自动置顶到首页，随手点一下就能累计次数</p>
        </div>

        <!-- Auto Task Tally Ranking -->
        <section class="tally-card">
          <div class="tally-head">
            <span class="bento-label">任务累计完成榜</span>
            <span class="tally-hint">自动汇总任务番茄与重复打卡</span>
          </div>
          <div v-if="taskAccumulationList.length > 0" class="tally-list">
            <div v-for="(item, idx) in taskAccumulationList" :key="item.id" class="tally-row">
              <span class="tally-rank">{{ idx + 1 }}</span>
              <span class="tally-title">{{ item.title }}</span>
              <div class="tally-pills">
                <span v-if="item.doneCount > 0" class="tally-pill done">完成 {{ item.doneCount }} 次</span>
                <span v-if="item.pomodoroCount > 0" class="tally-pill pomo">{{ item.pomodoroCount }} 番茄</span>
              </div>
            </div>
          </div>
          <p v-else class="tally-empty">完成任意待办或番茄钟后，这里会自动统计每项任务的累计次数</p>
        </section>
      </div>

      <!-- Tab 1: FlowIsle Bento Focus Telemetry -->
      <div v-else key="stats" class="hub-body">
        <!-- Asymmetric Hero Telemetry Card -->
        <section class="telemetry-hero">
          <div class="telemetry-hero-head">
            <span class="bento-label">专注概览</span>
            <div class="range-pills" role="group" aria-label="统计范围">
              <button
                v-for="opt in timeRangeOptions"
                :key="opt.value"
                type="button"
                class="range-pill"
                :class="{ active: timeRange === opt.value }"
                @click="timeRange = opt.value"
              >
                {{ opt.label }}
              </button>
            </div>
          </div>

          <div class="telemetry-hero-grid">
            <div class="telemetry-primary">
              <StatNumber
                :value="currentStats.focusMinutes < 60 ? currentStats.focusMinutes : Number((currentStats.focusMinutes / 60).toFixed(1))"
                :unit="currentStats.focusMinutes < 60 ? 'm' : 'h'"
                :size="28"
                class="telemetry-big-num"
              />
              <span class="telemetry-caption">专注时长 · {{ formatDuration(currentStats.focusMinutes) }}</span>
            </div>

            <div class="telemetry-side-stack">
              <div class="telemetry-mini-row">
                <span class="t-label">番茄</span>
                <span class="t-val accent">{{ currentStats.pomodoros }}</span>
              </div>
              <div class="telemetry-mini-row">
                <span class="t-label">完成任务</span>
                <span class="t-val">{{ currentStats.tasksCompleted }}</span>
              </div>
              <div class="telemetry-mini-row">
                <span class="t-label">连续专注</span>
                <span class="t-val">{{ state.streakDays }} 天</span>
              </div>
            </div>
          </div>
        </section>

        <!-- Unified Rhythm Bento Card (Trend ⇄ Heatmap) -->
        <section class="rhythm-card">
          <div class="rhythm-head">
            <div class="rhythm-switch" role="tablist" aria-label="图表视图">
              <button
                type="button"
                role="tab"
                class="rhythm-tab"
                :class="{ active: chartMode === 'trend' }"
                :aria-selected="chartMode === 'trend'"
                @click="chartMode = 'trend'"
              >
                7 日节奏
              </button>
              <button
                type="button"
                role="tab"
                class="rhythm-tab"
                :class="{ active: chartMode === 'heatmap' }"
                :aria-selected="chartMode === 'heatmap'"
                @click="chartMode = 'heatmap'"
              >
                热力日历
              </button>
              <button
                type="button"
                role="tab"
                class="rhythm-tab"
                :class="{ active: chartMode === 'isometric' }"
                :aria-selected="chartMode === 'isometric'"
                @click="chartMode = 'isometric'"
              >
                <PixelIcon name="cube" :size="14" />
                <span>2.5D 体素</span>
              </button>
            </div>

            <div v-if="chartMode === 'heatmap'" class="heat-tools">
              <span class="month-label">{{ monthYear }}</span>
              <button type="button" class="mini-nav-btn" aria-label="上一月" title="上一月" @click="prevMonth">
                <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M10 3.5L5.5 8l4.5 4.5" />
                </svg>
              </button>
              <button type="button" class="mini-nav-btn" aria-label="下一月" title="下一月" @click="nextMonth">
                <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M6 3.5L10.5 8 6 12.5" />
                </svg>
              </button>
            </div>
            <span v-else-if="chartMode === 'isometric'" class="rhythm-sub">近 12 周脉冲</span>
            <span v-else class="rhythm-sub">单位：番茄数</span>
          </div>

          <!-- 7-Day Pixel Rhythm Chart -->
          <div v-if="chartMode === 'trend'" class="trend-deck">
            <div class="trend-bars">
              <div v-for="(item, idx) in weekTrend" :key="idx" class="trend-col" :title="`${item.day}：${item.pomodoros} 番茄 · ${item.minutes} 分钟`">
                <span class="trend-val">{{ item.pomodoros > 0 ? item.pomodoros : '' }}</span>
                <div class="trend-bar-wrap">
                  <div
                    class="trend-bar"
                    :class="{ empty: item.pomodoros === 0, today: idx === weekTrend.length - 1 }"
                    :style="{ height: steppedBarHeight(item.pomodoros) }"
                  />
                </div>
                <span class="trend-day" :class="{ today: idx === weekTrend.length - 1 }">{{ idx === weekTrend.length - 1 ? '今' : item.day }}</span>
              </div>
            </div>
          </div>

          <!-- 2.5D Isometric Voxel Heatmap -->
          <div v-else-if="chartMode === 'isometric'" class="iso-deck">
            <IsometricHeatmap
              :data="isoHeatmapData"
              :selected-date="selectedDate"
              @select="handleSelectIsoDate"
            />
            <div v-if="selectedDate" class="day-detail-strip">
              <div class="day-detail-top">
                <span class="day-detail-date">{{ selectedDateLabel }}</span>
                <span class="day-detail-summary mono-num">
                  {{ selectedStat?.pomodoros ?? 0 }} 番茄 · {{ formatDuration(selectedStat?.focusMinutes ?? 0) }} · {{ selectedStat?.tasksCompleted ?? 0 }} 任务
                </span>
              </div>
              <div v-if="selectedCompletedTitles.length > 0" class="day-detail-tags">
                <span v-for="(t, i) in selectedCompletedTitles.slice(0, 4)" :key="i" class="day-tag">{{ t }}</span>
              </div>
            </div>
          </div>

          <!-- Monthly Heatmap Calendar -->
          <div v-else class="heatmap-deck">
            <div class="heatmap-weekdays">
              <span v-for="d in weekDays" :key="d" class="weekday">{{ d }}</span>
            </div>
            <div class="heatmap-grid" :class="{ detailed: heatExpanded }">
              <div
                v-for="(day, i) in calendarDays"
                :key="i"
                :class="['heat-cell', `intensity-${day.intensity}`, { empty: !day.day, selected: selectedDate === day.date }]"
                @click="selectDay(day)"
              >
                <span v-if="day.day" class="day-number">{{ day.day }}</span>
                <span
                  v-if="day.day && (day.pomodoros > 0 || day.tasks > 0)"
                  class="cell-indicator"
                  :class="{ 'has-tasks': day.tasks > 0 }"
                  aria-hidden="true"
                />
              </div>
            </div>

            <div v-if="selectedDate" class="day-detail-strip">
              <div class="day-detail-top">
                <span class="day-detail-date">{{ selectedDateLabel }}</span>
                <span class="day-detail-summary">
                  {{ selectedStat?.pomodoros ?? 0 }} 番茄 · {{ formatDuration(selectedStat?.focusMinutes ?? 0) }} · {{ selectedStat?.tasksCompleted ?? 0 }} 任务
                </span>
              </div>
              <div v-if="selectedCompletedTitles.length > 0" class="day-detail-tags">
                <span v-for="(t, i) in selectedCompletedTitles.slice(0, 4)" :key="i" class="day-tag">{{ t }}</span>
              </div>
              <div v-else-if="selectedScheduledTasks.length > 0" class="day-detail-tags">
                <span v-for="t in selectedScheduledTasks.slice(0, 4)" :key="t.id" class="day-tag" :class="{ done: t.done }">
                  {{ t.done ? '✓' : '·' }} {{ t.title }}
                </span>
              </div>
            </div>
          </div>
        </section>

        <!-- Companion Milestone Bridge Card -->
        <section class="achievements-card">
          <div class="ach-bridge-head">
            <div class="ach-bridge-title">
              <img
                :src="selectedCompanion.sitUrl"
                :alt="currentCompanionName"
                width="20"
                height="20"
                class="ach-companion-mini"
              />
              <span class="bento-label">伙伴里程碑</span>
              <span class="ach-progress">{{ unlockedCount }} / {{ allAchievements.length }}</span>
            </div>
            <button
              type="button"
              class="ach-album-link"
              @click="statsSection = 'companions'"
            >
              去相册佩戴 →
            </button>
          </div>

          <div class="ach-crest-strip" role="group" aria-label="里程碑像素印记预览">
            <button
              v-for="item in allAchievements"
              :key="item.id"
              type="button"
              class="ach-crest-slot"
              :class="{
                unlocked: item.unlockedAt !== null,
                selected: selectedBadge?.id === item.id,
                pinned: currentPinnedId === item.id,
              }"
              :title="`${item.name} · ${item.description}（${item.rewardLabel}）`"
              @click="toggleBadge(item, $event)"
            >
              <img
                v-if="selectedCompanion.badges[item.id]"
                :src="selectedCompanion.badges[item.id]"
                :alt="item.name"
                width="24"
                height="24"
                class="ach-crest-img"
              />
              <span v-else class="ach-crest-fallback">{{ item.icon }}</span>
              <span v-if="currentPinnedId === item.id" class="ach-pin-dot" aria-hidden="true" />
            </button>
          </div>

          <div v-if="selectedBadge" class="ach-detail">
            <div class="ach-detail-top">
              <strong>{{ selectedBadge.name }}</strong>
              <span class="ach-detail-reward">{{ selectedBadge.rewardLabel }}</span>
            </div>
            <div class="ach-detail-bottom">
              <span>{{ selectedBadge.description }}（{{ selectedBadge.progress }}/{{ selectedBadge.target }}）</span>
              <button
                v-if="selectedBadge.unlockedAt !== null"
                type="button"
                class="ach-pin-btn"
                :class="{ active: currentPinnedId === selectedBadge.id }"
                @click="handleQuickPinFromStats(selectedBadge, $event)"
              >
                {{ currentPinnedId === selectedBadge.id ? '已佩戴 ✓' : `戴给${currentCompanionName}` }}
              </button>
            </div>
          </div>

          <div v-else-if="nextMilestone" class="ach-next-row">
            <div class="ach-next-copy">
              <span class="ach-next-label">下一站「{{ nextMilestone.name }}」</span>
              <span class="ach-next-reward">{{ nextMilestone.rewardLabel }}</span>
            </div>
            <div class="ach-next-meter">
              <div class="ach-next-bar">
                <span class="bayer-progress-fill" :style="{ width: `${Math.min(100, Math.round((nextMilestone.progress / nextMilestone.target) * 100))}%` }" />
              </div>
              <span class="ach-next-nums">{{ nextMilestone.progress }}/{{ nextMilestone.target }}</span>
            </div>
          </div>

          <div v-else class="ach-all-done">
            ✦ 全部里程碑已达成 · 共获赠 +{{ achievementStarlightBonus }} 星光
          </div>
        </section>

        <!-- Data-driven Day/Night Pixel Horizon Landscape Banner -->
        <PixelHorizonBanner
          :daily-minutes="horizonMinutes"
          :focus-progress="timerProgress"
          :is-dark="resolvedColorMode === 'dark'"
          :active="timerRunning"
          caption="山脊是近 30 天专注 · 帆船是本轮进度"
        />
      </div>
    </Transition>
  </div>
</template>

<style scoped>
@reference "../styles.css";

.stats-page {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  gap: 10px;
  min-height: 0;
  overflow: hidden;
  padding: 10px 12px 12px;
  color: var(--v2-ink);
  font-family: var(--font-ui);
}

/* Top 3-Segment Sliding Hub Tabs */
.hub-tabs {
  position: relative;
  display: grid;
  grid-template-columns: repeat(var(--seg-count, 3), minmax(0, 1fr));
  padding: 2px;
  border-radius: 11px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
  flex-shrink: 0;
}

.hub-tab-thumb {
  position: absolute;
  top: 2px;
  bottom: 2px;
  left: 2px;
  width: calc((100% - 4px) / var(--seg-count, 3));
  border-radius: 8px;
  background: var(--v2-surface);
  border: 1px solid color-mix(in srgb, var(--v2-accent) 22%, var(--v2-line));
  box-shadow: var(--floating-pill-shadow);
  transform: translate3d(calc(var(--seg-index, 0) * 100%), 0, 0);
  transition: transform 220ms cubic-bezier(0.22, 1.06, 0.36, 1);
  pointer-events: none;
  z-index: 0;
}

.hub-tab-btn {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  border: 0;
  background: transparent;
  color: var(--v2-muted);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  border-radius: 8px;
  transition: color 140ms ease;
}

.hub-tab-btn:hover {
  color: var(--v2-ink);
}

.hub-tab-btn.active {
  color: var(--v2-accent);
  font-weight: 650;
}

.hub-tab-badge {
  padding: 0 5px;
  height: 15px;
  line-height: 15px;
  border-radius: 5px;
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
  font-size: 10px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.hub-body {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
  scrollbar-gutter: stable;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 0 2px 16px 0;
  overscroll-behavior: contain;
}

.hub-body > * {
  flex-shrink: 0;
}

.hub-body::-webkit-scrollbar {
  width: 4px;
}

.hub-body::-webkit-scrollbar-track {
  background: transparent;
}

.hub-body::-webkit-scrollbar-thumb {
  background: var(--ui-hover);
  border-radius: 2px;
}

.companion-hub-body {
  padding-right: 4px;
}

.bento-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 650;
  color: var(--v2-secondary);
}

.bento-label::before {
  content: '';
  width: 5px;
  height: 5px;
  border-radius: 1px;
  background: var(--v2-accent);
  opacity: 0.8;
}

/* ===== Tab 1: Telemetry Hero ===== */
.telemetry-hero {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 13px 14px;
  border-radius: 15px;
  border: 1px solid var(--v2-line-soft);
  background:
    radial-gradient(ellipse at 92% 10%, var(--v2-glow), transparent 64%),
    var(--v2-surface);
  box-shadow: inset 0 1px 0 var(--v2-specular), 0 6px 16px var(--v2-shadow);
  flex-shrink: 0;
}

.telemetry-hero-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.range-pills {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: var(--ui-well);
}

.range-pill {
  padding: 2px 7px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--v2-muted);
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}

.range-pill:hover {
  color: var(--v2-ink);
}

.range-pill.active {
  background: var(--v2-accent);
  color: var(--v2-on-accent);
  font-weight: 600;
}

.telemetry-hero-grid {
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  gap: 10px;
  align-items: center;
}

.telemetry-primary {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 10px 12px;
  border-radius: 11px;
  background: var(--ui-well);
}

.telemetry-big-num {
  color: var(--v2-accent);
}

.telemetry-caption {
  font-size: 10.5px;
  color: var(--v2-muted);
  font-variant-numeric: tabular-nums;
}

.telemetry-side-stack {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.telemetry-mini-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5px 9px;
  border-radius: 8px;
  background: var(--ui-well);
  font-size: 11px;
}

.t-label {
  color: var(--v2-muted);
}

.t-val {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--v2-ink);
}

.t-val.accent {
  color: var(--v2-accent);
}

/* Unified Rhythm Card */
.rhythm-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 13px;
  border-radius: 14px;
  border: 1px solid var(--v2-line-soft);
  background: var(--v2-surface);
  box-shadow: inset 0 1px 0 var(--v2-specular);
  flex-shrink: 0;
}

.rhythm-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.rhythm-switch {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: var(--ui-well);
}

.rhythm-tab {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--v2-muted);
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
}

.rhythm-tab.active {
  background: var(--v2-surface);
  color: var(--v2-ink);
  font-weight: 650;
  box-shadow: 0 1px 3px var(--v2-shadow);
}

.rhythm-sub,
.month-label {
  font-size: 10.5px;
  color: var(--v2-muted);
}

.heat-tools {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.mini-nav-btn {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  border: 1px solid var(--v2-line-soft);
  background: var(--ui-well);
  color: var(--v2-secondary);
  font-size: 12px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.mini-nav-btn:hover {
  background: var(--ui-hover);
  color: var(--v2-ink);
}

.trend-deck {
  padding: 6px 4px 2px;
}

.trend-bars {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
  align-items: end;
  height: 112px;
}

.trend-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  height: 100%;
  justify-content: flex-end;
}

.trend-val {
  font-size: 10px;
  font-weight: 650;
  color: var(--v2-accent);
  font-variant-numeric: tabular-nums;
  min-height: 13px;
}

.trend-bar-wrap {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  height: 78px;
  width: 100%;
}

.trend-bar {
  width: 16px;
  border-radius: 2px 2px 0 0;
  background: repeating-linear-gradient(to top, var(--v2-accent) 0 4px, transparent 4px 7px);
  opacity: 0.78;
  transition: height 280ms cubic-bezier(0.22, 1, 0.36, 1);
}

.trend-bar.today {
  opacity: 1;
}

.trend-bar.empty {
  background: var(--v2-line);
  opacity: 0.7;
}

.trend-day {
  font-size: 10px;
  color: var(--v2-muted);
}

.trend-day.today {
  color: var(--v2-accent);
  font-weight: 700;
}

/* Heatmap */
.heatmap-weekdays {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 4px;
  margin-bottom: 4px;
}

.weekday {
  font-size: 10px;
  color: var(--v2-muted);
  text-align: center;
}

.heatmap-grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 4px;
}

.heat-cell {
  aspect-ratio: 1.2;
  border-radius: 7px;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  cursor: pointer;
  border: 1px solid transparent;
  transition: border-color 140ms ease, background-color 140ms ease;
}

.heat-cell.empty {
  background: transparent;
  cursor: default;
}

.heat-cell.intensity-0 { background: var(--ui-well); }
.heat-cell.intensity-1 { background: color-mix(in srgb, var(--v2-accent) 15%, var(--ui-well)); }
.heat-cell.intensity-2 { background: color-mix(in srgb, var(--v2-accent) 34%, var(--ui-well)); }
.heat-cell.intensity-3 { background: var(--v2-accent); }

.heat-cell.selected {
  border-color: var(--v2-accent);
}

.day-number {
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  color: var(--v2-secondary);
}

.heat-cell.intensity-3 .day-number {
  color: var(--v2-on-accent);
  font-weight: 700;
}

.cell-indicator {
  position: absolute;
  bottom: 3px;
  right: 3px;
  width: 3px;
  height: 3px;
  background: var(--v2-accent);
}

.cell-indicator.has-tasks {
  background: var(--v2-break);
}

.heat-cell.intensity-3 .cell-indicator {
  background: var(--v2-on-accent);
}

.day-detail-strip {
  margin-top: 8px;
  padding: 8px 10px;
  border-radius: 9px;
  background: var(--ui-well);
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.day-detail-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 11px;
}

.day-detail-date {
  font-weight: 650;
  color: var(--v2-ink);
}

.day-detail-summary {
  color: var(--v2-secondary);
  font-variant-numeric: tabular-nums;
  font-size: 10.5px;
}

.day-detail-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.day-tag {
  padding: 2px 6px;
  border-radius: 5px;
  background: var(--v2-surface);
  color: var(--v2-secondary);
  font-size: 10px;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.day-tag.done {
  color: var(--v2-break);
}

/* Companion Milestone Bridge Card */
.achievements-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 11px 12px;
  border-radius: 13px;
  border: 1px solid var(--v2-line-soft);
  background: var(--v2-surface);
  box-shadow: inset 0 1px 0 var(--v2-specular);
  flex-shrink: 0;
}

.ach-bridge-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ach-bridge-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.ach-companion-mini {
  width: 20px;
  height: 20px;
  image-rendering: pixelated;
  flex-shrink: 0;
}

.ach-progress {
  font-size: 10.5px;
  font-weight: 650;
  color: var(--v2-muted);
  font-variant-numeric: tabular-nums;
}

.ach-album-link {
  padding: 2px 8px;
  border-radius: 6px;
  border: 1px solid color-mix(in srgb, var(--v2-accent) 26%, var(--v2-line));
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 600;
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 140ms ease, color 140ms ease;
}

.ach-album-link:hover {
  background: var(--v2-accent);
  color: var(--v2-on-accent);
}

.ach-crest-strip {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: 4px;
}

.ach-crest-slot {
  position: relative;
  aspect-ratio: 1;
  padding: 2px;
  border-radius: 8px;
  border: 1px solid var(--v2-line-soft);
  background: var(--ui-well);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease, transform 120ms ease;
}

.ach-crest-slot:hover {
  border-color: color-mix(in srgb, var(--v2-accent) 34%, var(--v2-line));
  transform: translateY(-1px);
}

.ach-crest-slot.unlocked {
  background: var(--v2-surface);
  border-color: color-mix(in srgb, var(--v2-accent) 24%, var(--v2-line));
}

.ach-crest-slot.selected {
  border-color: var(--v2-accent);
  background: var(--v2-accent-soft);
}

.ach-crest-slot.pinned {
  border-color: var(--v2-accent);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--v2-accent) 28%, transparent);
}

.ach-crest-img {
  width: 24px;
  height: 24px;
  display: block;
  image-rendering: pixelated;
  filter: grayscale(0.9) opacity(0.4);
  transition: filter 160ms ease;
}

.ach-crest-slot.unlocked .ach-crest-img {
  filter: none;
}

.ach-crest-fallback {
  font-size: 11px;
  color: var(--v2-muted);
}

.ach-pin-dot {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 5px;
  height: 5px;
  border-radius: 1px;
  background: var(--v2-accent);
}

.ach-detail {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 7px 9px;
  border-radius: 8px;
  background: var(--ui-well);
  font-size: 10.5px;
  color: var(--v2-secondary);
  line-height: 1.45;
}

.ach-detail-top,
.ach-detail-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ach-detail-top strong {
  color: var(--v2-ink);
  font-size: 11px;
}

.ach-detail-reward {
  color: var(--v2-accent);
  font-weight: 600;
  font-size: 10px;
}

.ach-pin-btn {
  padding: 2px 7px;
  border-radius: 5px;
  border: 1px solid color-mix(in srgb, var(--v2-accent) 30%, transparent);
  background: var(--v2-surface);
  color: var(--v2-accent);
  font-family: inherit;
  font-size: 10px;
  font-weight: 650;
  cursor: pointer;
  flex-shrink: 0;
}

.ach-pin-btn.active {
  background: var(--v2-accent);
  color: var(--v2-on-accent);
}

.ach-next-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px 9px;
  border-radius: 8px;
  background: var(--ui-well);
}

.ach-next-copy {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 10.5px;
}

.ach-next-label {
  color: var(--v2-ink);
  font-weight: 600;
}

.ach-next-reward {
  color: var(--v2-accent);
  font-size: 10px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ach-next-meter {
  display: flex;
  align-items: center;
  gap: 7px;
}

.ach-next-bar {
  flex: 1;
  height: 4px;
  border-radius: 2px;
  background: color-mix(in srgb, var(--v2-line) 75%, transparent);
  overflow: hidden;
}

.ach-next-bar > span {
  display: block;
  height: 100%;
  background: var(--v2-accent);
  transition: width 240ms ease;
}

.ach-next-nums {
  font-size: 10px;
  font-weight: 650;
  color: var(--v2-muted);
  font-variant-numeric: tabular-nums;
}

.ach-all-done {
  padding: 6px 9px;
  border-radius: 8px;
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
  font-size: 10.5px;
  font-weight: 600;
  text-align: center;
}

/* ===== Tab 2: Counters & Accumulation ===== */
.counter-hero-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 13px;
  border-radius: 14px;
  border: 1px solid var(--v2-line-soft);
  background:
    radial-gradient(ellipse at 92% 10%, var(--v2-glow), transparent 64%),
    var(--v2-surface);
  box-shadow: inset 0 1px 0 var(--v2-specular);
  flex-shrink: 0;
}

.counter-hero-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.counter-hero-sub {
  margin-top: 3px;
  font-size: 10.5px;
  color: var(--v2-muted);
}

.counter-hero-stat {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 1px;
  flex-shrink: 0;
}

.accent-num {
  color: var(--v2-accent);
}

.counter-hero-unit {
  font-size: 10px;
  color: var(--v2-muted);
}

.counter-add-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.counter-add-input {
  flex: 1;
  min-width: 0;
  height: 32px;
  padding: 0 9px;
  border-radius: 8px;
  border: 1px solid var(--v2-line-soft);
  background: var(--ui-well);
  color: var(--v2-ink);
  font-size: 11.5px;
  outline: none;
}

.counter-add-input:focus {
  border-color: color-mix(in srgb, var(--v2-accent) 50%, transparent);
  background: var(--v2-popover);
}

.counter-unit-select {
  appearance: none;
  -webkit-appearance: none;
  height: 32px;
  line-height: 30px;
  padding: 0 22px 0 10px;
  border-radius: 8px;
  border: 1px solid var(--v2-line-soft);
  background-color: var(--ui-well);
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='8' viewBox='0 0 8 8' fill='none' stroke='%238b9199' stroke-width='1.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2 3l2 2 2-2'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 7px center;
  color: var(--v2-ink);
  font-family: inherit;
  font-size: 11px;
  text-align: center;
  cursor: pointer;
  flex-shrink: 0;
  outline: none;
}

.counter-unit-select:focus {
  border-color: color-mix(in srgb, var(--v2-accent) 50%, transparent);
  background-color: var(--v2-popover);
}

.counter-add-btn {
  height: 32px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, #000 14%, var(--v2-accent));
  background: var(--v2-accent);
  color: var(--v2-on-accent);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 550;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
}

.counter-add-btn:disabled {
  opacity: 0.42;
  cursor: default;
}

.counter-bento-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  flex-shrink: 0;
}

.counter-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 11px;
  border-radius: 13px;
  border: 1px solid var(--v2-line-soft);
  background: var(--v2-surface);
  box-shadow: inset 0 1px 0 var(--v2-specular);
  min-width: 0;
}

.counter-card.pinned {
  border-color: color-mix(in srgb, var(--v2-accent) 26%, var(--v2-line));
}

.counter-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  min-width: 0;
}

.counter-name {
  font-size: 12px;
  font-weight: 600;
  color: var(--v2-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.counter-card-tools {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
}

.counter-mini-btn {
  padding: 1px 5px;
  border-radius: 5px;
  border: 1px solid var(--v2-line-soft);
  background: var(--ui-well);
  color: var(--v2-muted);
  font-family: inherit;
  font-size: 9.5px;
  cursor: pointer;
}

.counter-mini-btn.active {
  background: var(--v2-accent-soft);
  border-color: color-mix(in srgb, var(--v2-accent) 30%, transparent);
  color: var(--v2-accent);
  font-weight: 600;
}

.counter-mini-btn.danger:hover {
  color: var(--v2-danger);
}

.counter-card-readout {
  display: flex;
  align-items: baseline;
  gap: 4px;
  flex-wrap: wrap;
}

.counter-total-num {
  color: var(--v2-ink);
}

.counter-unit {
  font-size: 11px;
  color: var(--v2-muted);
}

.counter-today-pill {
  margin-left: auto;
  padding: 1px 5px;
  border-radius: 5px;
  background: var(--ui-well);
  color: var(--v2-secondary);
  font-size: 10px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.counter-card-actions {
  display: flex;
  gap: 5px;
}

.counter-step-btn {
  height: 27px;
  border-radius: 7px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 650;
  cursor: pointer;
  transition: transform 140ms ease, background-color 140ms ease;
}

.counter-step-btn:active:not(:disabled) {
  transform: translate3d(0, 1px, 0) scale(0.96);
}

.counter-step-btn.undo {
  width: 34px;
  border: 1px solid var(--v2-line-soft);
  background: var(--ui-well);
  color: var(--v2-muted);
}

.counter-step-btn.undo:disabled {
  opacity: 0.35;
  cursor: default;
}

.counter-step-btn.plus {
  flex: 1;
  border: 1px solid color-mix(in srgb, var(--v2-accent) 30%, transparent);
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
}

.counter-step-btn.plus:hover {
  background: var(--v2-accent);
  color: var(--v2-on-accent);
}

.counter-empty {
  padding: 20px 14px;
  text-align: center;
  border-radius: 12px;
  border: 1px dashed var(--v2-line);
  background: var(--v2-surface);
}

.counter-empty-title {
  margin: 0 0 4px;
  font-size: 12px;
  font-weight: 600;
  color: var(--v2-secondary);
}

.counter-empty-sub {
  margin: 0;
  font-size: 10.5px;
  color: var(--v2-muted);
}

/* Task Tally Card */
.tally-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 11px 12px;
  border-radius: 13px;
  border: 1px solid var(--v2-line-soft);
  background: var(--v2-surface);
  box-shadow: inset 0 1px 0 var(--v2-specular);
  flex-shrink: 0;
}

.tally-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.tally-hint {
  font-size: 10px;
  color: var(--v2-muted);
}

.tally-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.tally-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 8px;
  background: var(--ui-well);
  min-width: 0;
}

.tally-rank {
  width: 16px;
  height: 16px;
  border-radius: 4px;
  background: var(--v2-surface);
  color: var(--v2-accent);
  font-size: 10px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.tally-title {
  flex: 1;
  min-width: 0;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--v2-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tally-pills {
  display: inline-flex;
  gap: 4px;
  flex-shrink: 0;
}

.tally-pill {
  padding: 1px 6px;
  border-radius: 5px;
  font-size: 10px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.tally-pill.done {
  background: color-mix(in srgb, var(--v2-break) 14%, transparent);
  color: var(--v2-break);
}

.tally-pill.pomo {
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
}

.tally-empty {
  margin: 0;
  padding: 8px 0;
  font-size: 11px;
  color: var(--v2-muted);
  text-align: center;
}

.pixel-swap-next-enter-active,
.pixel-swap-prev-enter-active {
  transition: opacity 160ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
.pixel-swap-next-leave-active,
.pixel-swap-prev-leave-active {
  transition: opacity 110ms ease;
}
.pixel-swap-next-enter-from {
  opacity: 0;
  transform: translate3d(10px, 0, 0);
}
.pixel-swap-prev-enter-from {
  opacity: 0;
  transform: translate3d(-10px, 0, 0);
}
.pixel-swap-next-leave-to,
.pixel-swap-prev-leave-to {
  opacity: 0;
}

.counter-vanish-leave-active {
  transition: opacity 140ms steps(3, end), transform 140ms ease;
}
.counter-vanish-leave-to {
  opacity: 0;
  transform: scale(0.95);
}

@media (max-width: 349px) {
  .telemetry-hero-grid,
  .counter-bento-grid {
    grid-template-columns: 1fr;
  }
}
</style>
