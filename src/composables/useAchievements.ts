import { ref, watch, computed } from 'vue'
import { readTextFile, writeTextFile, mkdir, BaseDirectory } from '@tauri-apps/plugin-fs'

export type CompanionFrameUnlockId = 'star' | 'glass' | 'gold'

export interface Achievement {
  id: string
  name: string
  icon: string
  description: string
  target: number
  progress: number
  unlockedAt: number | null
  /** 解锁赠送的伴侣星光点数（可直接用于兑换场景背景） */
  rewardStarlight: number
  /** 面向用户的简短联动回报说明 */
  rewardLabel: string
  /** 解锁的伙伴纪念画相框 */
  unlockFrameId?: CompanionFrameUnlockId
  /** 解锁赠送的高级动态背景 ID */
  unlockBackgroundId?: string
  /** 解锁的伙伴专属互动台词 */
  whisperBonus?: string
}

interface AchievementState {
  streakDays: number
  lastFocusDate: string | null
  totalPomodoros: number
  earlyBirdCount: number
  nightOwlCount: number
}

const ACHIEVEMENTS_FILE = 'focus-island/achievements.json'

const defaultAchievements: Achievement[] = [
  {
    id: 'star-1',
    name: '启明星',
    icon: '★',
    description: '累计完成 10 个番茄专注',
    target: 10,
    progress: 0,
    unlockedAt: null,
    rewardStarlight: 20,
    rewardLabel: '+20 ✦ · 赠「星芒相框」',
    unlockFrameId: 'star',
    whisperBonus: '✦ 启明星亮起啦！我们一起走过前 10 轮心流了',
  },
  {
    id: 'star-2',
    name: '晨曦星',
    icon: '★★',
    description: '累计完成 50 个番茄专注',
    target: 50,
    progress: 0,
    unlockedAt: null,
    rewardStarlight: 45,
    rewardLabel: '+45 ✦ · 赠「琉璃相框」',
    unlockFrameId: 'glass',
    whisperBonus: '✦ 50 个番茄达成！这份默契像清晨的光一样稳',
  },
  {
    id: 'star-3',
    name: '璀璨星',
    icon: '★★★',
    description: '累计完成 200 个番茄专注',
    target: 200,
    progress: 0,
    unlockedAt: null,
    rewardStarlight: 100,
    rewardLabel: '+100 ✦ · 赠「金辉相框」',
    unlockFrameId: 'gold',
    whisperBonus: '✦ 璀璨星守护着你的 200 次深潜，相册为你镀上金边',
  },
  {
    id: 'streak-1',
    name: '初燃',
    icon: '⚡',
    description: '连续专注 3 天',
    target: 3,
    progress: 0,
    unlockedAt: null,
    rewardStarlight: 25,
    rewardLabel: '+25 ✦ · 解锁连击互动台词',
    whisperBonus: '✦ 连续专注火花燃起来了，今天也稳稳推进！',
  },
  {
    id: 'streak-2',
    name: '持续',
    icon: '⚡⚡',
    description: '连续专注 7 天',
    target: 7,
    progress: 0,
    unlockedAt: null,
    rewardStarlight: 55,
    rewardLabel: '+55 ✦ · 免费解锁「番茄温室」动态背景',
    unlockBackgroundId: 'motif-tomato',
    whisperBonus: '✦ 整整一周的坚持！温室里的日光都是你种出来的',
  },
  {
    id: 'streak-3',
    name: '燎原',
    icon: '⚡⚡⚡',
    description: '连续专注 30 天',
    target: 30,
    progress: 0,
    unlockedAt: null,
    rewardStarlight: 120,
    rewardLabel: '+120 ✦ · 免费解锁「星际信号」动态背景',
    unlockBackgroundId: 'motif-star',
    whisperBonus: '✦ 三十天星火燎原，星际信号正在为你的节奏闪烁',
  },
  {
    id: 'early-bird',
    name: '晨光者',
    icon: '☀',
    description: '清晨 6 点前开始专注',
    target: 1,
    progress: 0,
    unlockedAt: null,
    rewardStarlight: 30,
    rewardLabel: '+30 ✦ · 解锁清晨问候彩蛋',
    whisperBonus: '✦ 晨光者你好，趁世界还没醒来，我们先偷一段安静时光',
  },
  {
    id: 'night-owl',
    name: '守夜人',
    icon: '☽',
    description: '深夜 23 点后仍在专注',
    target: 1,
    progress: 0,
    unlockedAt: null,
    rewardStarlight: 30,
    rewardLabel: '+30 ✦ · 解锁守夜人彩蛋',
    whisperBonus: '✦ 守夜人辛苦啦，星光和我都陪着你，忙完早点歇息',
  },
]

const achievements = ref<Achievement[]>(JSON.parse(JSON.stringify(defaultAchievements)))
const state = ref<AchievementState>({
  streakDays: 0,
  lastFocusDate: null,
  totalPomodoros: 0,
  earlyBirdCount: 0,
  nightOwlCount: 0,
})
const loaded = ref(false)
let loadPromise: Promise<void> | null = null

async function load() {
  try {
    const raw = await readTextFile(ACHIEVEMENTS_FILE, { baseDir: BaseDirectory.AppData })
    const parsed = JSON.parse(raw)
    if (parsed.achievements) {
      achievements.value = defaultAchievements.map(def => {
        const saved = parsed.achievements.find((a: Partial<Achievement>) => a.id === def.id)
        if (!saved) return { ...def }
        // 保留用户进度与解锁时间，同时始终使用最新的奖励联动配置
        return {
          ...def,
          progress: typeof saved.progress === 'number' ? saved.progress : def.progress,
          unlockedAt: typeof saved.unlockedAt === 'number' ? saved.unlockedAt : null,
        }
      })
    }
    if (parsed.state) {
      state.value = { ...state.value, ...parsed.state }
    }
  } catch {
    achievements.value = JSON.parse(JSON.stringify(defaultAchievements))
  }
  loaded.value = true
}

function ensureLoaded() {
  if (loaded.value || loadPromise) return
  loadPromise = load().finally(() => {
    loadPromise = null
  })
}

async function save() {
  if (!loaded.value) return
  try {
    await mkdir('focus-island', { baseDir: BaseDirectory.AppData, recursive: true })
    await writeTextFile(
      ACHIEVEMENTS_FILE,
      JSON.stringify({ achievements: achievements.value, state: state.value }),
      { baseDir: BaseDirectory.AppData },
    )
  } catch (e) {
    console.error('Failed to save achievements', e)
  }
}

watch([achievements, state], save, { deep: true })

function getDateString(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function unlockAchievement(id: string) {
  const achievement = achievements.value.find(a => a.id === id)
  if (achievement && !achievement.unlockedAt) {
    achievement.unlockedAt = Date.now()
    achievement.progress = achievement.target
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('flowisle:companion-reaction', {
          detail: {
            kind: 'done',
            whisper: `✦ 解锁「${achievement.name}」· ${achievement.rewardLabel}`,
          },
        }),
      )
    }
  }
}

function updateProgress(id: string, progress: number) {
  const achievement = achievements.value.find(a => a.id === id)
  if (achievement && !achievement.unlockedAt) {
    achievement.progress = Math.min(progress, achievement.target)
    if (achievement.progress >= achievement.target) {
      unlockAchievement(id)
    }
  }
}

export function useAchievements() {
  ensureLoaded()

  function recordPomodoro() {
    state.value.totalPomodoros++
    updateProgress('star-1', state.value.totalPomodoros)
    updateProgress('star-2', state.value.totalPomodoros)
    updateProgress('star-3', state.value.totalPomodoros)

    const today = getDateString()
    if (state.value.lastFocusDate !== today) {
      const yesterdayDate = new Date()
      yesterdayDate.setDate(yesterdayDate.getDate() - 1)
      const yesterday = getDateString(yesterdayDate)
      if (state.value.lastFocusDate === yesterday) {
        state.value.streakDays++
      } else {
        state.value.streakDays = 1
      }
      state.value.lastFocusDate = today
      updateProgress('streak-1', state.value.streakDays)
      updateProgress('streak-2', state.value.streakDays)
      updateProgress('streak-3', state.value.streakDays)
    }
  }

  function recordEarlyBird() {
    state.value.earlyBirdCount++
    unlockAchievement('early-bird')
  }

  function recordNightOwl() {
    state.value.nightOwlCount++
    unlockAchievement('night-owl')
  }

  const unlockedCount = computed(() => achievements.value.filter(a => a.unlockedAt !== null).length)

  const totalCount = computed(() => achievements.value.length)

  const unlockedAchievementIds = computed(() =>
    new Set(achievements.value.filter(a => a.unlockedAt !== null).map(a => a.id)),
  )

  const achievementStarlightBonus = computed(() =>
    achievements.value.reduce((sum, a) => sum + (a.unlockedAt !== null ? a.rewardStarlight : 0), 0),
  )

  const unlockedFrameIds = computed<CompanionFrameUnlockId[]>(() =>
    achievements.value
      .filter((a): a is Achievement & { unlockFrameId: CompanionFrameUnlockId } =>
        a.unlockedAt !== null && Boolean(a.unlockFrameId),
      )
      .map(a => a.unlockFrameId),
  )

  const milestoneUnlockedBackgroundIds = computed<string[]>(() =>
    achievements.value
      .filter((a): a is Achievement & { unlockBackgroundId: string } =>
        a.unlockedAt !== null && Boolean(a.unlockBackgroundId),
      )
      .map(a => a.unlockBackgroundId),
  )

  const unlockedMilestoneWhispers = computed<string[]>(() =>
    achievements.value
      .filter((a): a is Achievement & { whisperBonus: string } =>
        a.unlockedAt !== null && Boolean(a.whisperBonus),
      )
      .map(a => a.whisperBonus),
  )

  const nextMilestone = computed<Achievement | null>(() => {
    const locked = achievements.value.filter(a => a.unlockedAt === null)
    if (!locked.length) return null
    return [...locked].sort((a, b) => (b.progress / b.target) - (a.progress / a.target))[0]
  })

  const starAchievements = computed(() => achievements.value.filter(a => a.id.startsWith('star-')))

  const streakAchievements = computed(() => achievements.value.filter(a => a.id.startsWith('streak-')))

  const specialAchievements = computed(() => achievements.value.filter(a => a.id === 'early-bird' || a.id === 'night-owl'))

  return {
    achievements,
    state,
    unlockedCount,
    totalCount,
    unlockedAchievementIds,
    achievementStarlightBonus,
    unlockedFrameIds,
    milestoneUnlockedBackgroundIds,
    unlockedMilestoneWhispers,
    nextMilestone,
    starAchievements,
    streakAchievements,
    specialAchievements,
    recordPomodoro,
    recordEarlyBird,
    recordNightOwl,
    getDateString,
  }
}
