import { computed, readonly, ref } from 'vue'
import { BaseDirectory, mkdir, readTextFile, writeTextFile } from '@tauri-apps/plugin-fs'
import { todayString } from './useTasks'
import { triggerCompanionReaction } from './useCompanion'

export interface CounterItem {
  id: string
  name: string
  unit: string
  total: number
  todayDate: string
  todayCount: number
  dailyGoal: number
  pinned: boolean
  createdAt: number
  updatedAt: number
}

const DIR = 'focus-island'
const FILE = `${DIR}/counters.json`
const FS_OPTS = { baseDir: BaseDirectory.AppData }

const counters = ref<CounterItem[]>([])
const loaded = ref(false)
let loadingPromise: Promise<void> | undefined
let pendingSave = Promise.resolve()

function currentTodayCount(item: CounterItem): number {
  return item.todayDate === todayString.value ? item.todayCount : 0
}

function save() {
  if (!loaded.value) return
  const snapshot = JSON.stringify(counters.value)
  pendingSave = pendingSave.then(async () => {
    try {
      await mkdir(DIR, { ...FS_OPTS, recursive: true })
      await writeTextFile(FILE, snapshot, FS_OPTS)
    } catch {
      // ignore outside Tauri runtime
    }
  })
}

async function load() {
  try {
    const raw = JSON.parse(await readTextFile(FILE, FS_OPTS))
    if (Array.isArray(raw)) {
      counters.value = raw
        .filter((item: Partial<CounterItem>) => typeof item?.id === 'string' && typeof item?.name === 'string' && item.name.trim().length > 0)
        .map((item: Partial<CounterItem>) => ({
          id: item.id!,
          name: item.name!.trim(),
          unit: (item.unit ?? '次').trim() || '次',
          total: Math.max(0, Math.floor(Number(item.total ?? 0))),
          todayDate: typeof item.todayDate === 'string' ? item.todayDate : todayString.value,
          todayCount: Math.max(0, Math.floor(Number(item.todayCount ?? 0))),
          dailyGoal: Math.max(0, Math.floor(Number(item.dailyGoal ?? 0))),
          pinned: Boolean(item.pinned),
          createdAt: Number(item.createdAt ?? Date.now()),
          updatedAt: Number(item.updatedAt ?? Date.now()),
        }))
    }
  } catch {
    // First run has no counters yet.
  }
  loaded.value = true
}

function addCounter(name: string, unit = '次', dailyGoal = 0, pinned = true): CounterItem | null {
  const cleanName = name.trim()
  if (!cleanName) return null
  const now = Date.now()
  const item: CounterItem = {
    id: crypto.randomUUID(),
    name: cleanName.slice(0, 28),
    unit: (unit.trim() || '次').slice(0, 6),
    total: 0,
    todayDate: todayString.value,
    todayCount: 0,
    dailyGoal: Math.max(0, Math.min(999, Math.floor(dailyGoal || 0))),
    pinned,
    createdAt: now,
    updatedAt: now,
  }
  counters.value = [item, ...counters.value]
  save()
  return item
}

function incrementCounter(id: string, delta = 1) {
  const today = todayString.value
  let reachedGoal = false
  counters.value = counters.value.map(item => {
    if (item.id !== id) return item
    const baseToday = item.todayDate === today ? item.todayCount : 0
    const nextToday = Math.max(0, baseToday + delta)
    const nextTotal = Math.max(0, item.total + delta)
    if (delta > 0 && item.dailyGoal > 0 && baseToday < item.dailyGoal && nextToday >= item.dailyGoal) {
      reachedGoal = true
    }
    return {
      ...item,
      total: nextTotal,
      todayDate: today,
      todayCount: nextToday,
      updatedAt: Date.now(),
    }
  })
  save()
  if (reachedGoal) {
    triggerCompanionReaction('task-done')
  }
}

function decrementCounter(id: string) {
  const today = todayString.value
  counters.value = counters.value.map(item => {
    if (item.id !== id || item.total <= 0) return item
    const baseToday = item.todayDate === today ? item.todayCount : 0
    return {
      ...item,
      total: Math.max(0, item.total - 1),
      todayDate: today,
      todayCount: Math.max(0, baseToday - 1),
      updatedAt: Date.now(),
    }
  })
  save()
}

function togglePinCounter(id: string) {
  counters.value = counters.value.map(item =>
    item.id === id ? { ...item, pinned: !item.pinned, updatedAt: Date.now() } : item,
  )
  save()
}

function removeCounter(id: string) {
  counters.value = counters.value.filter(item => item.id !== id)
  save()
}

const pinnedCounters = computed(() =>
  counters.value.filter(c => c.pinned).slice(0, 4),
)

const totalAccumulatedCount = computed(() =>
  counters.value.reduce((sum, item) => sum + item.total, 0),
)

export function useCounters() {
  if (!loaded.value) {
    loadingPromise ??= load()
  }
  return {
    counters: readonly(counters),
    pinnedCounters,
    totalAccumulatedCount,
    currentTodayCount,
    addCounter,
    incrementCounter,
    decrementCounter,
    togglePinCounter,
    removeCounter,
  }
}
