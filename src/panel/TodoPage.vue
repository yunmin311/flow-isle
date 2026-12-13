<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount, onActivated, onDeactivated, nextTick } from 'vue'
import { useTasks, getTaskTimeCategory, isTaskDoneOnDate, isRepeatEnded, formatRepeatLabel, todayString, type Task, type RepeatOptions } from '../composables/useTasks'
import { useTaskGroups } from '../composables/useTaskGroups'
import { useTimerBridge } from '../composables/useTimerBridge'
import { getCategoryColor } from '../composables/useMemos'
import TaskGroupDialog from './TaskGroupDialog.vue'
import CalendarDatePicker from './CalendarDatePicker.vue'
import RepeatPicker from './RepeatPicker.vue'
import PixelIcon from '../components/PixelIcon.vue'
import PixelTomatoBadge from '../components/PixelTomatoBadge.vue'
import StatNumber from '../components/StatNumber.vue'
import { triggerPixelBurstFromEvent, triggerPixelBurstAtElement, triggerPixelDissolveAtElement } from '../utils/pixelSpark'
import { triggerCompanionReaction } from '../composables/useCompanion'

const props = defineProps<{ initialTab?: string; searchQuery?: string }>()
const emit = defineEmits<{
  viewDetail: [taskId: string],
  tabChange: [tab: string],
  activeTabLabel: [label: string]
}>()

const {
  tasks,
  addTask,
  toggleComplete,
  deleteTask,
  updateTask,
  setTaskRepeat,
  incrementPomodoro,
  touchTask,
  toggleSubtask,
  todayTasks,
  tomorrowTasks,
  weekTasks,
  laterTasks,
  completedTasks,
  groupTasks,
} = useTasks()
const { groups } = useTaskGroups()
const {
  start,
  pause,
  resume,
  running,
  activeTaskId,
  displayTime,
  phase,
  abandon,
  setSubtaskContext,
  activeSubtaskId,
} = useTimerBridge()

// --- Tab state ---
type TabKey = string
const activeTab = ref<TabKey>(props.initialTab ?? 'today')

// Watch for external tab changes (e.g. navigation from home page)
watch(() => props.initialTab, (tab) => {
  if (tab) {
    activeTab.value = tab
    nextTick(() => {
      setTimeout(() => {
        const el = tabScrollRef.value?.querySelector(`.tab-item.active`)
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
        }
      }, 50)
    })
  }
})

// --- Category Tabs Dropdown & Overflow check ---
const tabScrollRef = ref<HTMLElement | null>(null)
const hasOverflow = ref(false)
const showTabsDropdown = ref(false)

const checkOverflow = () => {
  if (tabScrollRef.value) {
    const el = tabScrollRef.value
    hasOverflow.value = el.scrollWidth > el.clientWidth
  }
}

const selectTab = (key: string) => {
  activeTab.value = key
  showTabsDropdown.value = false
  nextTick(() => {
    const el = tabScrollRef.value?.querySelector(`.tab-item.active`)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
    }
  })
}

let targetScrollLeft = 0
let currentScrollLeft = 0
let isScrolling = false

const handleWheel = (e: WheelEvent) => {
  if (!tabScrollRef.value) return
  
  const el = tabScrollRef.value
  
  // Sync target and high-precision current scrollLeft with the actual scroll position if not animating
  if (!isScrolling) {
    targetScrollLeft = el.scrollLeft
    currentScrollLeft = el.scrollLeft
  }
  
  // Decrease delta step multiplier to 0.35 (from 0.5) to make it tighter and more precise
  const multiplier = 0.35
  const maxScroll = el.scrollWidth - el.clientWidth
  
  // Accumulate the target scroll
  targetScrollLeft = Math.max(0, Math.min(maxScroll, targetScrollLeft + e.deltaY * multiplier))
  
  if (!isScrolling) {
    isScrolling = true
    const animate = () => {
      if (!tabScrollRef.value) {
        isScrolling = false
        return
      }
      
      const container = tabScrollRef.value
      
      // If external scroll happens (e.g. click to center), sync currentScrollLeft
      if (Math.abs(container.scrollLeft - Math.round(currentScrollLeft)) > 1) {
        currentScrollLeft = container.scrollLeft
      }
      
      const diff = targetScrollLeft - currentScrollLeft
      
      // Increase damping factor to 0.28 (from 0.15) to make it catch up faster, eliminating lag/choppiness
      if (Math.abs(diff) > 0.5) {
        currentScrollLeft += diff * 0.28
        container.scrollLeft = Math.round(currentScrollLeft)
        requestAnimationFrame(animate)
      } else {
        currentScrollLeft = targetScrollLeft
        container.scrollLeft = Math.round(targetScrollLeft)
        isScrolling = false
      }
    }
    requestAnimationFrame(animate)
  }
}


const showGroupDialog = ref(false)

// --- Quick-add state ---
const newTitle = ref('')
const selectedGroupId = ref<string | null>(null)
const selectedDate = ref<string | null>(formatDateStr(new Date()))
const showDatePicker = ref(false)
const showGroupDropdown = ref(false)
const showRepeatMenu = ref(false)
const repeatConfig = ref<RepeatOptions | null>(null)
const quickAddRef = ref<HTMLInputElement | null>(null)

// --- Completed section ---
const showCompleted = ref(false)

// --- Batch operations (completed tab) ---
const selectedIds = ref<Set<string>>(new Set())
const selectionMode = ref(false)

const allCompletedIds = computed(() => displayTasks.value.map(t => t.id))
const allSelected = computed(() => allCompletedIds.value.length > 0 && allCompletedIds.value.every(id => selectedIds.value.has(id)))
const someSelected = computed(() => selectedIds.value.size > 0)
const olderThan7dCount = computed(() => {
  const cutoff = Date.now() - 7 * 86400000
  return completedTasks.value.filter(t => t.updatedAt < cutoff).length
})

function toggleOneSelected(id: string) {
  const next = new Set(selectedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selectedIds.value = next
  if (next.size === 0) selectionMode.value = false
}

function toggleSelectAll() {
  if (allSelected.value) {
    selectedIds.value = new Set()
    selectionMode.value = false
  } else {
    selectedIds.value = new Set(allCompletedIds.value)
    selectionMode.value = true
  }
}

function dissolveTasksById(ids: string[], tone: 'accent' | 'break' = 'accent') {
  // 最多同时对前 4 张可见卡片触发像素消散，兼顾视觉反馈与内存占用
  let triggered = 0
  for (const id of ids) {
    if (triggered >= 4) break
    const card = document.querySelector(`.task-card[data-task-id="${CSS.escape(id)}"]`) as HTMLElement | null
    if (card) {
      triggerPixelDissolveAtElement(card, tone)
      triggered += 1
    }
  }
}

function deleteSelected() {
  if (selectedIds.value.size === 0) return
  const ids = [...selectedIds.value]
  dissolveTasksById(ids, 'accent')
  for (const id of ids) deleteTask(id)
  selectedIds.value = new Set()
  selectionMode.value = false
}

function restoreSelected() {
  if (selectedIds.value.size === 0) return
  const ids = [...selectedIds.value]
  dissolveTasksById(ids, 'break')
  for (const id of ids) toggleComplete(id)
  selectedIds.value = new Set()
  selectionMode.value = false
}

function deleteOlderThan7d() {
  const cutoff = Date.now() - 7 * 86400000
  const ids = completedTasks.value.filter(t => t.updatedAt < cutoff).map(t => t.id)
  if (ids.length === 0) return
  dissolveTasksById(ids, 'accent')
  for (const id of ids) deleteTask(id)
  selectedIds.value = new Set()
  selectionMode.value = false
}

function deleteAllCompleted() {
  const ids = completedTasks.value.map(t => t.id)
  if (ids.length === 0) return
  dissolveTasksById(ids, 'accent')
  for (const id of ids) deleteTask(id)
  selectedIds.value = new Set()
  selectionMode.value = false
}

// Clear selection when leaving the completed tab
watch(activeTab, (tab) => {
  if (tab !== 'completed') {
    selectedIds.value = new Set()
    selectionMode.value = false
  }
})

// --- Subtask expand state ---
const expandedSubtasks = ref<Set<string>>(new Set())

function toggleSubtaskExpand(taskId: string) {
  if (expandedSubtasks.value.has(taskId)) {
    expandedSubtasks.value.delete(taskId)
  } else {
    expandedSubtasks.value.add(taskId)
  }
}

// --- Show more pagination ---
const PAGE_SIZE = 10
const visibleCount = ref(PAGE_SIZE)

const displayVisibleTasks = computed<Task[]>(() => {
  const all = displayTasks.value
  return all.slice(0, visibleCount.value)
})

const hasMoreTasks = computed(() => displayTasks.value.length > visibleCount.value)

function loadMore() {
  visibleCount.value += PAGE_SIZE
}

// reset pagination on tab change & sync tab selection back to parent & update default group for new tasks
watch(activeTab, (newTab) => {
  visibleCount.value = PAGE_SIZE
  emit('tabChange', newTab)
  
  // Set default group for new tasks if the selected tab is a custom group
  const systemTabs = ['today', 'tomorrow', 'week', 'later', 'completed']
  if (systemTabs.includes(newTab)) {
    selectedGroupId.value = null
  } else {
    selectedGroupId.value = newTab
  }
}, { immediate: true })

// Reset pagination when search query changes
watch(() => props.searchQuery, () => {
  visibleCount.value = PAGE_SIZE
})

// --- Context menu ---
const contextMenu = ref<{ taskId: string; x: number; y: number; completed: boolean; repeat: boolean } | null>(null)

// --- Helpers ---
function formatDateStr(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function formatShortDate(dateStr: string | null): string {
  if (!dateStr) return ''
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const [y, m, d] = dateStr.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  const diff = Math.floor((date.getTime() - today.getTime()) / (86400000))
  if (diff === 0) return '今天'
  if (diff === 1) return '明天'
  if (diff === -1) return '昨天'
  return `${m}/${d}`
}

function handleAddTask() {
  const t = newTitle.value.trim()
  if (!t) return
  addTask(
    t,
    selectedDate.value,
    selectedGroupId.value,
    undefined,
    repeatConfig.value
  )
  newTitle.value = ''
  triggerPixelBurstAtElement(quickAddRef.value, 'accent', 4, 'right')
  quickAddRef.value?.focus()
}

function handleStartTask(task: Task) {
  setSubtaskContext(null, null)
  if (activeTaskId.value === task.id) {
    if (running.value) pause()
    else resume()
  } else {
    touchTask(task.id)
    start(task.id, task.title)
  }
}

const todayStr = todayString

function isDoneToday(task: Task): boolean {
  return isTaskDoneOnDate(task, todayStr.value)
}

function handleStartSubtask(task: Task, subtaskId: string) {
  const sub = task.subtasks.find(s => s.id === subtaskId)
  if (sub) {
    touchTask(task.id)
    start(task.id, `${task.title} — ${sub.title}`, { id: sub.id, title: sub.title })
  }
}

function handleToggleComplete(taskId: string, event: MouseEvent) {
  const targetTask = tasks.value.find(t => t.id === taskId)
  const wasDone = targetTask ? isTaskDoneOnDate(targetTask, todayString.value) : false
  if (activeTaskId.value === taskId) {
    abandon()
  }
  toggleComplete(taskId)
  if (targetTask && !wasDone && isTaskDoneOnDate(targetTask, todayString.value)) {
    const checkbox = event.currentTarget
    if (checkbox instanceof HTMLButtonElement && window.matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      checkbox.dataset.completing = ''
    }
    triggerCompanionReaction('task-done')
  }
}

function handleDoneTimer(event?: MouseEvent) {
  if (!activeTaskId.value) return
  triggerPixelBurstFromEvent(event, 'accent', 9)
  incrementPomodoro(activeTaskId.value)
  abandon()
}

// --- Today all-done sunset (one-shot per day) ---
const SUNSET_SEEN_KEY = 'flowisle:today-sunset-seen'

function isTodayScoped(task: Task): boolean {
  if (task.repeat === 'daily') return !isRepeatEnded(task) && (!task.repeatStart || task.repeatStart <= todayStr.value)
  return task.dueDate === todayStr.value
}

const todayRemainingCount = computed(() => todayTasks.value.filter(t => !isDoneToday(t)).length)
const todayDoneCount = computed(() =>
  tasks.value.filter(t => isTaskDoneOnDate(t, todayStr.value) && isTodayScoped(t)).length,
)

const showTodaySunset = computed(() =>
  activeTab.value === 'today' &&
  !(props.searchQuery ?? '').trim() &&
  todayRemainingCount.value === 0 &&
  todayDoneCount.value > 0,
)

const sunsetSetting = ref(false)
let sunsetChecked = false

function syncSunsetPlayback() {
  if (!showTodaySunset.value || sunsetChecked) return
  sunsetChecked = true
  let seen = false
  try {
    seen = localStorage.getItem(SUNSET_SEEN_KEY) === todayStr.value
  } catch {
    seen = false
  }
  if (seen) return
  sunsetSetting.value = true
  try {
    localStorage.setItem(SUNSET_SEEN_KEY, todayStr.value)
  } catch {
    /* storage unavailable: still play once this session */
  }
}

watch(showTodaySunset, syncSunsetPlayback, { immediate: true })

// --- Search ---
function taskMatchesQuery(task: Task, query: string): boolean {
  if (!query) return true
  const q = query.trim().toLowerCase()
  if (!q) return true
  if (task.title.toLowerCase().includes(q)) return true
  if (task.note && task.note.toLowerCase().includes(q)) return true
  if (task.subtasks && task.subtasks.some(s => s.title.toLowerCase().includes(q))) return true
  return false
}

// --- Tabs ---
const allTabs = computed<{ key: string; label: string; count: number }[]>(() => {
  const tabs: { key: string; label: string; count: number }[] = [
    { key: 'today', label: '今天', count: todayTasks.value.length },
    { key: 'tomorrow', label: '明天', count: tomorrowTasks.value.length },
    { key: 'week', label: '本周', count: weekTasks.value.length },
    { key: 'later', label: '稍后', count: laterTasks.value.length },
    { key: 'completed', label: '已完成', count: completedTasks.value.length },
  ]
  for (const group of groups.value) {
    const groupTaskList = groupTasks(group.id)
    tabs.push({ key: group.id, label: group.name, count: groupTaskList.length })
  }
  return tabs
})

const activeTabLabel = computed(() => {
  const tab = allTabs.value.find(t => t.key === activeTab.value)
  return tab?.label ?? ''
})

watch(activeTabLabel, (label) => {
  emit('activeTabLabel', label)
}, { immediate: true })

// --- Display tasks ---
const displayTasks = computed<Task[]>(() => {
  const tab = activeTab.value
  const q = props.searchQuery ?? ''
  let list: Task[]
  if (tab === 'today') {
    list = [...todayTasks.value].sort((a, b) => {
      const catA = getTaskTimeCategory(a)
      const catB = getTaskTimeCategory(b)
      if (catA === catB) return 0
      if (catA === 'today') return -1
      return 1
    })
  } else if (tab === 'tomorrow') {
    list = tomorrowTasks.value
  } else if (tab === 'week') {
    list = weekTasks.value
  } else if (tab === 'later') {
    list = laterTasks.value
  } else if (tab === 'completed') {
    list = completedTasks.value
  } else {
    list = groupTasks(tab)
  }
  if (!q.trim()) return list
  return list.filter(t => taskMatchesQuery(t, q))
})

const displayCompleted = computed<Task[]>(() => {
  const tab = activeTab.value
  const q = (props.searchQuery ?? '').trim()
  if (tab === 'completed' || tab === 'today') return []
  let currentCompleted: Task[]
  if (tab === 'tomorrow') {
    currentCompleted = tasks.value.filter(t => t.completed && getTaskTimeCategory(t) === 'tomorrow')
  } else if (tab === 'week') {
    currentCompleted = tasks.value.filter(t => t.completed && getTaskTimeCategory(t) === 'week')
  } else if (tab === 'later') {
    currentCompleted = tasks.value.filter(t => t.completed && getTaskTimeCategory(t) === 'later')
  } else {
    currentCompleted = tasks.value.filter(t => t.completed && t.groupId === tab)
  }
  if (!q) return currentCompleted
  return currentCompleted.filter(t => taskMatchesQuery(t, q))
})

// --- Context menu ---
function onContextMenu(e: MouseEvent, task: Task) {
  e.preventDefault()
  if (contextMenu.value && contextMenu.value.taskId === task.id) {
    closeContextMenu()
  } else {
    contextMenu.value = { taskId: task.id, x: e.clientX, y: e.clientY, completed: task.completed, repeat: task.repeat === 'daily' }
    nextTick(() => {
      const menuEl = document.querySelector('.context-menu') as HTMLElement | null
      if (menuEl && contextMenu.value) {
        const menuWidth = menuEl.offsetWidth
        const menuHeight = menuEl.offsetHeight
        
        let adjustedX = e.clientX
        let adjustedY = e.clientY
        
        // If it overflows the right edge of the window
        if (e.clientX + menuWidth > window.innerWidth) {
          adjustedX = Math.max(0, e.clientX - menuWidth)
        }
        
        // If it overflows the bottom edge of the window
        if (e.clientY + menuHeight > window.innerHeight) {
          adjustedY = Math.max(0, e.clientY - menuHeight)
        }
        
        contextMenu.value = {
          taskId: task.id,
          x: adjustedX,
          y: adjustedY,
          completed: task.completed,
          repeat: task.repeat === 'daily'
        }
      }
    })
  }
}

function closeContextMenu() {
  contextMenu.value = null
}

function contextEditDetail() {
  if (!contextMenu.value) return
  const taskId = contextMenu.value.taskId
  closeContextMenu()
  emit('viewDetail', taskId)
}

function contextSetDate(dateStr: string) {
  if (!contextMenu.value) return
  updateTask(contextMenu.value.taskId, { dueDate: dateStr })
  closeContextMenu()
}

function contextDelete() {
  if (!contextMenu.value) return
  dissolveTasksById([contextMenu.value.taskId], 'accent')
  deleteTask(contextMenu.value.taskId)
  closeContextMenu()
}

function contextRestore() {
  if (!contextMenu.value) return
  toggleComplete(contextMenu.value.taskId)
  closeContextMenu()
}

function contextMoveToGroup(groupId: string | null) {
  if (!contextMenu.value) return
  updateTask(contextMenu.value.taskId, { groupId })
  closeContextMenu()
}

function contextToggleRepeat() {
  if (!contextMenu.value) return
  if (contextMenu.value.repeat) {
    setTaskRepeat(contextMenu.value.taskId, null)
  } else {
    setTaskRepeat(contextMenu.value.taskId, { repeat: 'daily' })
  }
  closeContextMenu()
}

const isMenuOnRight = computed(() => {
  if (!contextMenu.value) return false
  return contextMenu.value.x > 200
})

// --- Click outside ---
function onClickOutside() {
  closeContextMenu()
  showDatePicker.value = false
  showGroupDropdown.value = false
  showRepeatMenu.value = false
  showTabsDropdown.value = false
}

function onWindowClick(e: MouseEvent) {
  if (contextMenu.value) {
    const target = e.target as HTMLElement
    if (!target.closest('.context-menu')) {
      closeContextMenu()
    }
  }
}

function onWindowContextMenu(e: MouseEvent) {
  if (contextMenu.value) {
    const target = e.target as HTMLElement
    if (!target.closest('.context-menu') && !target.closest('.task-card')) {
      closeContextMenu()
    }
  }
}

// Group dropdown label
const selectedGroupLabel = computed(() => {
  if (!selectedGroupId.value) return '无分组'
  const g = groups.value.find(g => g.id === selectedGroupId.value)
  return g?.name ?? '无分组'
})

// Keyboard handler for Escape
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (selectionMode.value) {
      e.preventDefault()
      selectionMode.value = false
      selectedIds.value = new Set()
    } else if (showGroupDialog.value) {
      e.preventDefault()
      showGroupDialog.value = false
    } else if (contextMenu.value) {
      e.preventDefault()
      closeContextMenu()
    } else if (showDatePicker.value || showGroupDropdown.value || showRepeatMenu.value || showTabsDropdown.value) {
      e.preventDefault()
      showDatePicker.value = false
      showGroupDropdown.value = false
      showRepeatMenu.value = false
      showTabsDropdown.value = false
    }
  }
}

let resizeObserver: ResizeObserver | null = null
let windowListenersBound = false

function bindWindowListeners() {
  if (windowListenersBound) return
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('click', onClickOutside)
  window.addEventListener('click', onWindowClick, true)
  window.addEventListener('contextmenu', onWindowContextMenu, true)
  windowListenersBound = true
}

function unbindWindowListeners() {
  if (!windowListenersBound) return
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('click', onClickOutside)
  window.removeEventListener('click', onWindowClick, true)
  window.removeEventListener('contextmenu', onWindowContextMenu, true)
  windowListenersBound = false
}

function observeTabOverflow() {
  if (resizeObserver || !tabScrollRef.value) return
  checkOverflow()
  resizeObserver = new ResizeObserver(() => {
    checkOverflow()
  })
  resizeObserver.observe(tabScrollRef.value)
}

function stopObservingTabOverflow() {
  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  }
}

function scrollActiveTabIntoView(behavior: ScrollBehavior) {
  nextTick(() => {
    setTimeout(() => {
      const el = tabScrollRef.value?.querySelector(`.tab-item.active`)
      if (el) {
        el.scrollIntoView({ behavior, block: 'nearest', inline: 'center' })
      }
    }, 50)
  })
}

onMounted(() => {
  bindWindowListeners()
  if (tabScrollRef.value) {
    observeTabOverflow()
  }
  // Watch allTabs changes to recalculate overflow
  watch(() => allTabs.value, () => {
    nextTick(() => {
      checkOverflow()
    })
  }, { deep: true })

  // Instantly scroll active tab into view on mount (so returning from detail page centers the tab)
  scrollActiveTabIntoView('auto')
})

onActivated(() => {
  bindWindowListeners()
  observeTabOverflow()
})

onDeactivated(() => {
  unbindWindowListeners()
  stopObservingTabOverflow()
  closeContextMenu()
  showDatePicker.value = false
  showGroupDropdown.value = false
  showTabsDropdown.value = false
})

onBeforeUnmount(() => {
  unbindWindowListeners()
  stopObservingTabOverflow()
})
</script>

<template>
  <div class="todo-page" @click="onClickOutside">
    <!-- Tab bar as header -->
    <header class="todo-header" @click.stop>
      <div class="tab-scroll" ref="tabScrollRef" @wheel.prevent="handleWheel">
        <button
          v-for="tab in allTabs"
          :key="tab.key"
          class="tab-item"
          :class="{ active: activeTab === tab.key }"
          @click="selectTab(tab.key)"
        >
          <span
            v-if="tab.key !== 'today' && tab.key !== 'tomorrow' && tab.key !== 'week' && tab.key !== 'later' && tab.key !== 'completed' && groups.find(g => g.id === tab.key)"
            class="tab-group-dot"
            :style="{ backgroundColor: getCategoryColor(groups.find(g => g.id === tab.key)!.color).icon }"
          ></span>
          <span class="tab-label">{{ tab.label }}</span>
          <span v-if="tab.count > 0" class="tab-count">{{ tab.count }}</span>
        </button>
      </div>

      <!-- Category dropdown when overflowing -->
      <div v-if="hasOverflow" class="tabs-dropdown-container">
        <button
          class="header-btn dropdown-trigger"
          :class="{ active: showTabsDropdown }"
          @click.stop="showTabsDropdown = !showTabsDropdown"
          title="选择分类"
        >
          <PixelIcon name="chevron-down" :size="12" />
        </button>
        <div v-if="showTabsDropdown" class="tabs-dropdown-menu">
          <button
            v-for="tab in allTabs"
            :key="'drop-' + tab.key"
            class="tabs-dropdown-item"
            :class="{ active: activeTab === tab.key }"
            @click="selectTab(tab.key)"
          >
            <div class="tabs-drop-left">
              <span
                v-if="tab.key !== 'today' && tab.key !== 'tomorrow' && tab.key !== 'week' && tab.key !== 'later' && tab.key !== 'completed' && groups.find(g => g.id === tab.key)"
                class="tab-group-dot"
                :style="{ backgroundColor: getCategoryColor(groups.find(g => g.id === tab.key)!.color).icon }"
              ></span>
              <span class="tabs-drop-label">{{ tab.label }}</span>
            </div>
            <span v-if="tab.count > 0" class="tabs-drop-count">{{ tab.count }}</span>
          </button>
        </div>
      </div>

      <button class="header-btn gear-btn" @click.stop="showGroupDialog = !showGroupDialog" title="管理分组">
        <PixelIcon name="gear" :size="16" />
      </button>
    </header>

    <!-- Quick-add row (hidden on completed tab) -->
    <div v-if="activeTab !== 'completed'" class="quick-add" @click.stop>
      <div class="quick-add-input-row">
        <button class="inline-chip group-chip" :class="{ active: showGroupDropdown }" @click.stop="showGroupDropdown = !showGroupDropdown; showDatePicker = false; showRepeatMenu = false" :title="'分组: ' + selectedGroupLabel">
          <span v-if="selectedGroupId" class="group-dot" :style="{ backgroundColor: getCategoryColor(groups.find(g => g.id === selectedGroupId)?.color ?? 'yellow').icon }"></span>
          <PixelIcon v-else name="folder" :size="12" />
          <span class="chip-label">{{ selectedGroupLabel }}</span>
        </button>
        <input
          ref="quickAddRef"
          v-model="newTitle"
          class="quick-add-input"
          placeholder="添加任务..."
          @keydown.enter="handleAddTask"
          @click.stop
          @focus="showGroupDropdown = false; showDatePicker = false; showRepeatMenu = false"
        />
        <button class="inline-chip repeat-chip" :class="{ active: showRepeatMenu, on: !!repeatConfig }" @click.stop="showRepeatMenu = !showRepeatMenu; showDatePicker = false; showGroupDropdown = false" :title="repeatConfig ? '每天重复任务' : '设置重复'">
          <PixelIcon name="repeat" :size="12" />
          <span class="chip-label repeat-label">{{ repeatConfig ? '每天' : '重复' }}</span>
        </button>
        <button v-if="!repeatConfig" class="inline-chip date-chip" :class="{ active: showDatePicker }" @click.stop="showDatePicker = !showDatePicker; showGroupDropdown = false; showRepeatMenu = false" :title="'到期: ' + (formatShortDate(selectedDate) || '无日期')">
          <PixelIcon name="calendar" :size="12" />
          <span class="chip-label">{{ formatShortDate(selectedDate) || '无日期' }}</span>
        </button>
      </div>
      <!-- Repeat picker popup -->
      <div v-if="showRepeatMenu" class="chip-dropdown repeat-popover" @click.stop>
        <RepeatPicker
          :repeat="repeatConfig?.repeat ?? null"
          :time="repeatConfig?.time ?? null"
          :start="repeatConfig?.start ?? null"
          :end="repeatConfig?.end ?? null"
          @apply="repeatConfig = $event"
          @close="showRepeatMenu = false"
        />
      </div>
      <!-- Group dropdown popup -->
      <div v-if="showGroupDropdown" class="chip-dropdown group-dropdown-menu" @click.stop>
        <button class="group-dropdown-item" :class="{ active: !selectedGroupId }" @click="selectedGroupId = null; showGroupDropdown = false">
          无分组
        </button>
        <button
          v-for="group in groups"
          :key="group.id"
          class="group-dropdown-item"
          :class="{ active: selectedGroupId === group.id }"
          @click="selectedGroupId = group.id; showGroupDropdown = false"
        >
          <span class="group-dot" :style="{ backgroundColor: getCategoryColor(group.color).icon }"></span>
          {{ group.name }}
        </button>
      </div>
      <!-- Date picker popup -->
      <div v-if="showDatePicker" class="chip-dropdown date-picker-menu" @click.stop>
        <CalendarDatePicker
          v-model="selectedDate"
          :clearable="true"
          @close="showDatePicker = false"
        />
      </div>
    </div>

    <!-- Completed tab: batch toolbar -->
    <div v-if="activeTab === 'completed' && displayTasks.length > 0" class="batch-toolbar" @click.stop>
      <div class="batch-left">
        <button
          class="batch-select-all"
          :class="{ checked: allSelected, partial: someSelected && !allSelected }"
          @click="toggleSelectAll"
          :title="allSelected ? '取消全选' : '全选'"
        >
          <svg v-if="allSelected" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M20 6L9 17l-5-5"/></svg>
          <span v-else-if="someSelected" class="partial-bar"></span>
        </button>
        <span class="batch-hint" @click="selectionMode = !selectionMode">
          {{ someSelected ? `已选 ${selectedIds.size}` : (selectionMode ? '点击任务进行选择' : '批量管理') }}
        </span>
      </div>
      <div class="batch-right">
        <button v-if="someSelected" class="batch-btn restore" @click="restoreSelected" title="恢复所选任务">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>
          <span>恢复</span>
        </button>
        <button v-if="someSelected" class="batch-btn danger" @click="deleteSelected" title="删除所选">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-2 14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/></svg>
          <span>删除所选</span>
        </button>
        <button v-if="olderThan7dCount > 0" class="batch-btn subtle" @click="deleteOlderThan7d" title="删除 7 天前的已完成任务">
          清理7天前
        </button>
        <button v-if="displayTasks.length > 0" class="batch-btn subtle danger" @click="deleteAllCompleted" title="删除全部已完成任务">
          全部删除
        </button>
      </div>
    </div>

    <!-- Task list -->
    <TransitionGroup name="task-complete" tag="div" class="task-list">
      <!-- Today all done: calm one-shot pixel sunset -->
      <div v-if="showTodaySunset" key="sunset" class="today-sunset">
        <div class="sunset-scene" :class="{ 'is-setting': sunsetSetting }" aria-hidden="true">
          <svg class="sunset-svg" width="192" height="40" viewBox="0 0 96 20" shape-rendering="crispEdges">
            <rect class="sunset-sky" x="0" y="0" width="96" height="12" />
            <rect class="sunset-sky-low" x="0" y="8" width="96" height="4" />
            <g class="sunset-sun">
              <rect x="46" y="6" width="4" height="1" />
              <rect x="45" y="7" width="6" height="1" />
              <rect x="44" y="8" width="8" height="2" />
              <rect x="45" y="10" width="6" height="1" />
              <rect x="46" y="11" width="4" height="1" />
            </g>
            <rect class="sunset-sea" x="0" y="12" width="96" height="8" />
            <rect class="sunset-glint" x="43" y="14" width="10" height="1" />
            <rect class="sunset-glint" x="46" y="17" width="4" height="1" />
          </svg>
        </div>
        <p class="sunset-copy">今天的任务都完成了</p>
      </div>

      <div
        v-if="displayTasks.length === 0 && displayCompleted.length === 0 && !showTodaySunset"
        key="empty"
        class="empty-state"
        :class="{ 'is-search-empty': searchQuery?.trim() }"
      >
        <span>{{ searchQuery?.trim() ? '没有匹配的任务' : '暂无任务' }}</span>
      </div>

      <template v-for="(task, index) in displayVisibleTasks" :key="task.id">
        <div
          v-if="activeTab === 'today' && getTaskTimeCategory(task) === 'overdue' && (index === 0 || getTaskTimeCategory(displayVisibleTasks[index-1]) === 'today')"
          class="overdue-divider"
        >
          <span class="divider-label">已过期</span>
        </div>
        <div
          class="task-card"
          :data-task-id="task.id"
          :class="{
            'is-running': activeTaskId === task.id,
            'is-completed': task.completed,
            'is-selected': activeTab === 'completed' && selectedIds.has(task.id),
            'has-group': Boolean(task.groupId),
          }"
          :style="task.groupId ? { '--card-stripe': getCategoryColor(groups.find(g => g.id === task.groupId)?.color ?? 'yellow').icon } : undefined"
          @contextmenu="onContextMenu($event, task)"
          @click="activeTab === 'completed' && selectionMode ? toggleOneSelected(task.id) : null"
        >
          <!-- Row 1: checkbox + title + actions -->
          <div class="task-row">
            <button
              v-if="activeTab === 'completed'"
              class="task-checkbox batch-checkbox"
              :class="{ checked: selectedIds.has(task.id) }"
              @click.stop="toggleOneSelected(task.id)"
              :title="selectedIds.has(task.id) ? '取消选择' : '选择'"
            >
              <svg v-if="selectedIds.has(task.id)" width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="square" stroke-linejoin="miter"><polyline points="3 8.5 6.5 12 13 4.5"/></svg>
            </button>
            <button
              class="task-checkbox"
              :class="{ checked: isDoneToday(task) }"
              :aria-pressed="isDoneToday(task)"
              aria-label="任务完成"
              @click.stop="handleToggleComplete(task.id, $event)"
              @animationend.self="delete ($event.currentTarget as HTMLButtonElement).dataset.completing"
              @animationcancel.self="delete ($event.currentTarget as HTMLButtonElement).dataset.completing"
            >
              <svg aria-hidden="true" width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="square" stroke-linejoin="miter"><polyline points="3 8.5 6.5 12 13 4.5"/></svg>
            </button>

            <span class="task-title" :class="{ 'line-through': task.completed || isDoneToday(task) }" @click="emit('viewDetail', task.id)">{{ task.title }}</span>

            <!-- Timer display (if running on this task) -->
            <div v-if="activeTaskId === task.id" class="task-timer" @click.stop>
              <span class="timer-pixel-pip" :class="{ paused: !running }" aria-hidden="true"></span>
              <span class="timer-phase">{{ phase === 'focus' ? '专注' : '休息' }}</span>
              <span class="timer-time"><StatNumber :value="displayTime" :size="16" inline /></span>
              <div class="timer-controls">
                <button class="timer-btn" :class="{ 'is-paused': !running }" @click.stop="running ? pause() : resume()" :title="running ? '暂停' : '继续'">
                  <svg v-if="running" width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>
                  <svg v-else width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 4.8v14.4L19.5 12z"/></svg>
                </button>
                <button class="timer-btn done-btn" @click.stop="handleDoneTimer($event)" title="完成">
                  <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" stroke-linejoin="miter"><polyline points="3 8.5 6.5 12 13 4.5"/></svg>
                </button>
                <button class="timer-btn stop-btn" @click.stop="abandon()" title="停止">
                  <svg width="9" height="9" viewBox="0 0 16 16" fill="currentColor"><rect x="3.5" y="3.5" width="9" height="9" rx="1"/></svg>
                </button>
              </div>
            </div>

            <!-- Play button (if not running on this task) -->
            <button
              v-else
              class="task-play-btn"
              @click.stop="handleStartTask(task)"
              title="开始专注"
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 4.8v14.4L19.5 12z"/></svg>
            </button>

            <!-- Subtask toggle button (next to play button) -->
            <button
              v-if="task.subtasks.length > 0"
              class="subtask-toggle-btn"
              :class="{ expanded: expandedSubtasks.has(task.id) }"
              @click.stop="toggleSubtaskExpand(task.id)"
              :title="expandedSubtasks.has(task.id) ? '收起子任务' : '展开子任务'"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="6 9 12 15 18 9"/>
              </svg>
            </button>
          </div>

          <!-- Row 2: meta badges -->
          <div v-if="task.repeat === 'daily' || task.dueDate || task.pomodoroCount > 0 || task.groupId || task.subtasks.length > 0" class="task-meta-row">
            <span v-if="task.repeat === 'daily'" class="task-repeat-badge">
              <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                <path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>
              </svg>
              {{ formatRepeatLabel(task) }}
            </span>
            <span
              v-if="task.repeat === 'daily' && (task.completionDates?.length ?? 0) > 0"
              class="task-tally-badge"
              title="累计打卡次数"
            >
              累计 {{ task.completionDates?.length ?? 0 }} 次
            </span>
            <PixelTomatoBadge v-if="task.pomodoroCount > 0" :count="task.pomodoroCount" compact title="专注次数" />
            <PixelTomatoBadge
              v-if="task.subtasks.length > 0"
              :subtasks-done="task.subtasks.filter(s => s.completed).length"
              :subtasks-total="task.subtasks.length"
              compact
              title="子任务进度"
            />
            <span v-if="task.dueDate && task.repeat !== 'daily'" class="task-date">
              {{ formatShortDate(task.dueDate) }}
            </span>
            <span v-if="task.groupId" class="task-group-badge">
              <span class="group-dot-sm" :style="{ backgroundColor: getCategoryColor(groups.find(g => g.id === task.groupId)?.color ?? 'yellow').icon }"></span>
              {{ groups.find(g => g.id === task.groupId)?.name ?? '' }}
            </span>
          </div>

          <!-- Subtasks (expanded) -->
          <div v-if="task.subtasks.length > 0 && expandedSubtasks.has(task.id)" class="subtask-list">
            <div
              v-for="sub in task.subtasks"
              :key="sub.id"
              class="subtask-row"
              :class="{ 'is-active-sub': activeSubtaskId === sub.id, completed: sub.completed }"
            >
              <button
                class="subtask-checkbox"
                :class="{ checked: sub.completed }"
                @click.stop="toggleSubtask(task.id, sub.id)"
              >
                <svg v-if="sub.completed" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M20 6L9 17l-5-5"/></svg>
              </button>
              <span class="subtask-title" :class="{ 'line-through': sub.completed }">{{ sub.title }}</span>
              <button
                class="subtask-play-btn"
                :class="{ active: activeSubtaskId === sub.id }"
                @click.stop="handleStartSubtask(task, sub.id)"
                title="开始子任务"
              >
                <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 4.8v14.4L19.5 12z"/></svg>
              </button>
            </div>
          </div>
        </div>
      </template>

      <!-- Load more -->
      <button v-if="hasMoreTasks" key="load-more" class="load-more-btn" @click="loadMore">
        加载更多 ({{ displayTasks.length - visibleCount }} 条)
      </button>

      <!-- Completed section -->
      <div v-if="displayCompleted.length > 0" key="completed-section" class="completed-section">
        <button class="completed-header" @click.stop="showCompleted = !showCompleted">
          <svg
            width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
            :style="{ transform: showCompleted ? 'rotate(90deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }"
          >
            <path d="M9 18l6-6-6-6"/>
          </svg>
          <span>已完成 ({{ displayCompleted.length }})</span>
        </button>
        <transition name="collapse">
          <div v-if="showCompleted" class="completed-list">
            <div
              v-for="task in displayCompleted"
              :key="task.id"
              class="task-card completed-card"
              @click="emit('viewDetail', task.id)"
            >
              <div class="task-row">
                <button v-if="!isRepeatEnded(task)" class="task-checkbox checked" @click.stop="toggleComplete(task.id)">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M20 6L9 17l-5-5"/></svg>
                </button>
                <span class="task-title" :class="{ 'line-through': !isRepeatEnded(task) }">{{ task.title }}</span>
                <span v-if="isRepeatEnded(task)" class="task-repeat-badge ended">已结束</span>
                <PixelTomatoBadge v-if="task.pomodoroCount > 0" :count="task.pomodoroCount" compact title="专注次数" />
              </div>
              <div v-if="task.dueDate || task.groupId || isRepeatEnded(task)" class="task-meta-row">
                <span v-if="isRepeatEnded(task)" class="task-repeat-badge">{{ formatRepeatLabel(task) }}</span>
                <span v-else-if="task.dueDate" class="task-date">{{ formatShortDate(task.dueDate) }}</span>
                <span v-if="task.groupId" class="task-group-badge">
                  <span class="group-dot-sm" :style="{ backgroundColor: getCategoryColor(groups.find(g => g.id === task.groupId)?.color ?? 'yellow').icon }"></span>
                  {{ groups.find(g => g.id === task.groupId)?.name ?? '' }}
                </span>
              </div>
            </div>
          </div>
        </transition>
      </div>
    </TransitionGroup>

    <!-- Context menu -->
    <teleport to=".panel-inner">
      <div
        v-if="contextMenu"
        class="context-menu"
        :style="{ left: contextMenu.x + 'px', top: contextMenu.y + 'px' }"
        @click.stop
      >
        <template v-if="!contextMenu.completed">
          <button class="context-menu-item" @click="contextEditDetail">编辑任务详情</button>
          <div class="context-menu-divider"></div>
          <template v-if="!contextMenu.repeat">
            <button class="context-menu-item" @click="contextSetDate(formatDateStr(new Date()))">今天到期</button>
            <button class="context-menu-item" @click="contextSetDate(formatDateStr(new Date(new Date().setDate(new Date().getDate() + 1))))">明天到期</button>
          </template>
          
          <div class="context-menu-item-with-submenu">
            <button class="context-menu-item submenu-trigger">
              <span>移动至分组</span>
              <span class="submenu-arrow">›</span>
            </button>
            <div class="context-sub-menu" :class="{ 'pos-left': isMenuOnRight }">
              <button class="context-menu-item flex-item" @click="contextMoveToGroup(null)">
                <span class="group-dot-sm" style="background-color: var(--v2-line)"></span>
                <span class="context-menu-text">无分组</span>
              </button>
              <div v-if="groups.length > 0" class="context-menu-divider"></div>
              <button
                v-for="group in groups"
                :key="group.id"
                class="context-menu-item flex-item"
                @click="contextMoveToGroup(group.id)"
              >
                <span class="group-dot-sm" :style="{ backgroundColor: getCategoryColor(group.color).icon }"></span>
                <span class="context-menu-text">{{ group.name }}</span>
              </button>
            </div>
          </div>

          <div class="context-menu-divider"></div>
          <button class="context-menu-item" @click="contextToggleRepeat">
            {{ contextMenu.repeat ? '取消每日重复' : '设为每日任务' }}
          </button>
          <div class="context-menu-divider"></div>
        </template>
        <template v-else>
          <button class="context-menu-item" @click="contextRestore">恢复</button>
          <div class="context-menu-divider"></div>
        </template>
        <button class="context-menu-item danger" @click="contextDelete">删除</button>
      </div>
    </teleport>

    <!-- TaskGroupDialog overlay -->
    <TaskGroupDialog v-if="showGroupDialog" @close="showGroupDialog = false" />
  </div>
</template>

<style scoped>
@reference "../styles.css";

.todo-page {
  --task-check-size: 15px;
  --task-row-gap: 8px;
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
  width: 100%;
  overflow: hidden;
  background: transparent;
  color: var(--v2-ink);
  font-family: var(--font-ui);
}

/* Header with integrated tabs */
.todo-header {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px var(--bento-inset);
  flex-shrink: 0;
  background: linear-gradient(var(--v2-line), var(--v2-line)) center bottom /
    calc(100% - 2 * var(--bento-inset)) 1px no-repeat;
}

.header-btn {
  width: 24px;
  height: 24px;
  border-radius: 5px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line);;
  color: var(--v2-muted);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
  flex-shrink: 0;
}

.header-btn:hover {
  background: var(--ui-hover);
  border-color: var(--v2-muted);
  color: var(--v2-ink);
}

/* Quick-add row */
.quick-add {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 6px var(--bento-inset);
  flex-shrink: 0;
}

.quick-add-input-row {
  display: flex;
  align-items: center;
  gap: 0;
  background: var(--v2-surface);
  border: 1px solid var(--v2-line);
  border-radius: 9px;
  box-shadow: var(--pixel-lcd-well);
  overflow: hidden;
  transition: border-color 180ms ease, box-shadow 180ms ease;
}

.quick-add-input-row:focus-within {
  border-color: color-mix(in srgb, var(--focus-color) 50%, transparent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--focus-color) 12%, transparent);
}

.inline-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 7px;
  background: none;
  border: none;
  border-right: 1px solid var(--v2-line);
  color: var(--v2-muted);
  font-size: 11px;
  line-height: 1;
  font-family: inherit;
  cursor: pointer;
  transition: all 0.15s;
  white-space: nowrap;
  flex-shrink: 0;
}

.inline-chip:hover,
.inline-chip.active {
  color: var(--v2-ink);
  background: var(--ui-well);
}

.chip-label {
  max-width: 48px;
  line-height: 1.15;
  overflow: hidden;
  text-overflow: ellipsis;
}

.group-chip .group-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}

.date-chip {
  border-right: none;
  border-left: 1px solid var(--v2-line);;
}

/* Repeat (daily) chip */
.repeat-chip {
  border-right: none;
  border-left: 1px solid var(--v2-line);;
}

.repeat-chip.on {
  color: var(--v2-accent);
  background: var(--v2-accent-soft);
}

.repeat-label {
  max-width: 62px;
}

.repeat-popover {
  right: 12px;
  padding: 0;
  min-width: 264px;
}

.task-repeat-badge {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 9px;
  line-height: 1.2;
  color: var(--v2-accent);
  background: var(--v2-accent-soft);
  padding: 1px 5px;
  border-radius: 4px;
}

.task-repeat-badge.ended {
  color: var(--v2-muted);
  background: var(--ui-well);
}

.quick-add-input {
  flex: 1;
  min-width: 0;
  background: transparent;
  border: none;
  padding: 5px 8px;
  font-size: 12.5px;
  color: var(--v2-ink);
  outline: none;
  font-family: inherit;
}

.quick-add-input::placeholder {
  color: var(--v2-muted);
}

.chip-dropdown {
  position: absolute;
  top: calc(100% - 10px);
  z-index: 50;
  min-width: 140px;
  padding: 4px;
  border-radius: 10px;
  background: var(--v2-popover);
  border: 1px solid var(--v2-line);
  box-shadow: 0 12px 28px var(--v2-shadow);
  margin-top: 4px;
}

.group-dropdown-menu {
  left: 12px;
}

.date-picker-menu {
  right: 12px;
  min-width: 120px;
}

.group-dropdown-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 7px 12px;
  border-radius: 6px;
  background: transparent;
  border: none;
  color: var(--v2-secondary);
  font-size: 12px;
  cursor: pointer;
  transition: all 0.15s;
  font-family: inherit;
  text-align: left;
}

.group-dropdown-item:hover {
  background: var(--ui-well);
  color: var(--v2-ink);
}

.group-dropdown-item.active {
  background: color-mix(in srgb, var(--focus-color) 15%, transparent);
  color: var(--focus-color);
}

.group-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

.group-dot-sm {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}

/* Tabs in header */
.tab-scroll {
  flex: 1;
  min-width: 0;
  display: flex;
  gap: 4px;
  overflow-x: auto;
  scrollbar-width: none;
}

.tab-scroll::-webkit-scrollbar {
  display: none;
}

.tab-item {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 5px 11px;
  border-radius: 999px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
  box-shadow: none;
  color: var(--v2-secondary);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 160ms ease, border-color 160ms ease, color 160ms ease;
  font-family: inherit;
  white-space: nowrap;
  flex-shrink: 0;
}

.tab-item:hover {
  background: var(--ui-hover);
  border-color: var(--v2-line);
  color: var(--v2-ink);
}

.tab-item.active {
  background-color: var(--v2-accent);
  border-color: transparent;
  box-shadow: var(--floating-pill-shadow);
  color: var(--v2-on-accent);
  font-weight: 620;
}

.tab-label {
  line-height: 1;
}

.tab-count {
  font-size: 9.5px;
  font-variant-numeric: tabular-nums;
  padding: 1px 4px;
  border-radius: 3px;
  background: color-mix(in srgb, var(--v2-ink) 8%, transparent);
}

.tab-item.active .tab-count {
  background: color-mix(in srgb, var(--v2-on-accent) 22%, transparent);
  color: var(--v2-on-accent);
}

.overdue-divider {
  display: flex;
  align-items: center;
  padding: 10px var(--bento-content-inset) 6px;
  gap: 12px;
}

.overdue-divider::before,
.overdue-divider::after {
  content: '';
  flex: 1;
  height: 2px;
  background: repeating-linear-gradient(
    90deg,
    color-mix(in srgb, var(--focus-color) 36%, transparent) 0 4px,
    transparent 4px 8px
  );
}

.overdue-divider::before {
  --dir: left;
}

.overdue-divider::after {
  --dir: right;
}

.divider-label {
  font-size: 10px;
  font-weight: 800;
  color: color-mix(in srgb, var(--focus-color) 60%, transparent);
  text-transform: uppercase;
  letter-spacing: 0.12em;
  white-space: nowrap;
  font-family: inherit;
}

.tab-group-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}

/* Task list */
.task-list {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
  scrollbar-gutter: stable both-edges;
  overscroll-behavior: contain;
  padding: 6px var(--bento-inset) 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.task-list::-webkit-scrollbar {
  width: 4px;
}

.task-list::-webkit-scrollbar-track {
  background: transparent;
}

.task-list::-webkit-scrollbar-thumb {
  background: var(--ui-hover);
  border-radius: 2px;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 28px var(--bento-inset);
  line-height: 1.5;
  text-align: center;
  color: var(--v2-muted);
  font-size: 13px;
  flex-shrink: 0;
}

/* Today all done: calm inline pixel sunset (non-blocking, plays once per day) */
.today-sunset {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  padding: 16px var(--bento-inset);
  text-align: center;
  pointer-events: none;
  flex-shrink: 0;
}

.sunset-scene {
  max-width: 100%;
  border-radius: 10px;
  border: 1px solid var(--card-border);
  box-shadow: var(--card-hairline);
  background: var(--v2-surface);
  overflow: clip;
}

.sunset-svg {
  display: block;
  max-width: 100%;
  height: auto;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
}

.sunset-sky {
  fill: color-mix(in srgb, var(--v2-accent) 10%, var(--v2-surface));
}

.sunset-sky-low {
  fill: color-mix(in srgb, #f0a35c 22%, var(--v2-surface));
}

.sunset-sun {
  fill: #f0a35c;
  filter: var(--pixel-outline);
}

.sunset-sea {
  fill: color-mix(in srgb, var(--v2-accent) 16%, var(--v2-surface));
}

.sunset-glint {
  fill: color-mix(in srgb, #f0a35c 72%, var(--v2-surface));
}

.sunset-scene.is-setting .sunset-sun {
  animation: todo-sunset-set 2.4s cubic-bezier(0.22, 0.61, 0.36, 1) both;
}

@keyframes todo-sunset-set {
  from { transform: translateY(-6px); }
  to { transform: translateY(0); }
}

@media (prefers-reduced-motion: reduce) {
  .sunset-scene.is-setting .sunset-sun {
    animation: none;
  }
}

.sunset-copy {
  margin: 0;
  font-size: 12px;
  line-height: var(--empty-copy-line-height);
  color: var(--v2-secondary);
}

/* Task card */
.task-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 7px 10px;
  border-radius: 10px;
  background: var(--v2-surface);
  border: 1px solid var(--v2-line);
  box-shadow: inset 0 1px 0 var(--v2-specular);
  transition: background-color 180ms ease, border-color 180ms ease, box-shadow 180ms ease;
  overflow: hidden;
  flex-shrink: 0;
}

.task-card:hover {
  background: color-mix(in srgb, var(--v2-accent) 4%, var(--v2-surface));
  border-color: color-mix(in srgb, var(--v2-accent) 30%, var(--v2-line));
  box-shadow: var(--card-hover-hairline);
}

.task-card.is-running {
  background: color-mix(in srgb, var(--v2-accent) 10%, var(--v2-surface));
  border-color: color-mix(in srgb, var(--v2-accent) 36%, var(--v2-line));
  box-shadow: var(--active-edge-highlight);
}

.task-card.completed-card {
  opacity: 0.55;
}

.task-card.completed-card:hover {
  opacity: 0.75;
}

.task-row {
  display: flex;
  align-items: center;
  gap: var(--task-row-gap);
  min-height: 28px;
}

.task-checkbox {
  width: var(--task-check-size);
  height: var(--task-check-size);
  border-radius: 4px;
  background: var(--ui-well);
  border: 1px solid var(--v2-muted);
  box-shadow: var(--pixel-keycap);
  color: var(--v2-muted);
  cursor: pointer;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  padding: 0;
}

.task-checkbox:hover {
  border-color: var(--v2-accent);
  background: var(--v2-accent-soft);
}

.task-checkbox:not(.checked, [data-completing]) > svg {
  visibility: hidden;
}

.task-checkbox:is(.checked, [data-completing]) {
  border-color: var(--active-fill-border);
  background-color: var(--v2-accent);
  background-image: var(--pixel-dither);
  box-shadow: var(--active-fill-highlight);
  color: var(--v2-on-accent);
}

.task-title {
  flex: 1;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--v2-ink);
  line-height: 1.35;
  min-width: 0;
  cursor: pointer;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
}

.task-title.line-through {
  text-decoration: line-through;
  color: var(--v2-muted);
}

.task-meta-row {
  display: flex;
  align-items: center;
  gap: 4px;
  padding-inline-start: calc(var(--task-check-size) + var(--task-row-gap));
  padding-top: 0;
  padding-bottom: 0;
  margin-top: 0;
}

.task-date {
  font-size: 9.5px;
  line-height: 1.2;
  color: var(--v2-muted);
  background: var(--ui-well);
  padding: 1px 5px;
  border-radius: 4px;
}

.task-group-badge {
  display: flex;
  align-items: center;
  gap: 2px;
  font-size: 9.5px;
  line-height: 1.2;
  color: var(--v2-muted);
  background: var(--ui-well);
  padding: 1px 5px 1px 3px;
  border-radius: 4px;
}

.task-play-btn {
  min-width: 22px;
  height: 22px;
  padding: 0;
  border-radius: 6px;
  font-size: 9px;
  font-weight: 600;
  background: var(--v2-accent-soft);
  border: 1px solid color-mix(in srgb, var(--focus-color) 32%, transparent);
  box-shadow: var(--pixel-keycap);
  color: var(--focus-color);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: opacity 0.15s, background 0.18s, border-color 0.18s, color 0.18s;
  flex-shrink: 0;
  opacity: 0.72;
}

.task-card:hover .task-play-btn,
.task-card:focus-within .task-play-btn {
  opacity: 1;
}

.task-play-btn svg {
  width: 11px;
  height: 11px;
}

.task-play-btn:hover {
  background-color: var(--v2-accent);
  background-image: var(--pixel-dither);
  border-color: color-mix(in srgb, #000 18%, var(--v2-accent));
  box-shadow: var(--pixel-bevel-sm);
  color: var(--v2-on-accent);
}

/* Timer display */
.task-timer {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--v2-accent) 10%, var(--v2-popover));
  border: 1px solid color-mix(in srgb, var(--v2-accent) 30%, var(--v2-line));
  box-shadow: inset 0 1px 0 var(--v2-specular), 0 2px 8px var(--v2-shadow);
  flex-shrink: 0;
}

.timer-pixel-pip {
  width: 6px;
  height: 6px;
  border-radius: 1px;
  background: var(--v2-accent);
  flex-shrink: 0;
  animation: todo-pip-beat 1.8s steps(2, end) infinite;
}

.timer-pixel-pip.paused {
  opacity: 0.4;
  animation: none;
}

@keyframes todo-pip-beat {
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.2); opacity: 0.65; }
}

.timer-phase {
  font-size: 10px;
  font-weight: 600;
  color: var(--focus-color);
  letter-spacing: 0.05em;
}

.timer-time {
  font-size: 14px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--v2-ink);
  min-width: 42px;
  text-align: center;
}

.timer-controls {
  display: flex;
  gap: 3px;
}

.timer-btn {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line);;
  color: var(--v2-secondary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s;
  padding: 0;
}

.timer-btn:hover {
  background: var(--ui-hover);
  color: var(--v2-ink);
}

.timer-btn.is-paused {
  background: color-mix(in srgb, var(--focus-color) 20%, transparent);
  border-color: color-mix(in srgb, var(--focus-color) 40%, transparent);
  color: var(--focus-color);
}

.done-btn {
  color: var(--v2-break);
}

.done-btn:hover {
  background: color-mix(in srgb, var(--v2-break) 14%, transparent);
  border-color: color-mix(in srgb, var(--v2-break) 32%, transparent);
  color: var(--v2-break);
}

.stop-btn {
  color: var(--v2-muted);
}

.stop-btn:hover {
  background: color-mix(in srgb, var(--v2-danger) 14%, transparent);
  border-color: color-mix(in srgb, var(--v2-danger) 32%, transparent);
  color: var(--v2-danger);
}

/* Subtask toggle button (next to play button) */
.subtask-toggle-btn {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line);;
  color: var(--v2-muted);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: all 0.2s;
  padding: 0;
  margin-left: 4px;
}

.subtask-toggle-btn:hover {
  background: var(--ui-hover);
  border-color: var(--v2-muted);
  color: var(--v2-ink);
}

.subtask-toggle-btn svg {
  transition: transform 0.2s;
}

.subtask-toggle-btn.expanded {
  background: var(--ui-hover);
  border-color: var(--v2-muted);
  color: var(--v2-secondary);
}

.subtask-toggle-btn.expanded svg {
  transform: rotate(180deg);
}

/* Subtasks */
.subtask-list {
  margin-top: 4px;
  margin-left: 22px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.subtask-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 6px;
  border-radius: 6px;
  min-height: 28px;
  transition: background 0.15s;
}

.subtask-row:hover {
  background: var(--ui-well);
}

.subtask-row.is-active-sub {
  background: color-mix(in srgb, var(--focus-color) 8%, transparent);
}

.subtask-row.completed {
  opacity: 0.5;
}

.subtask-checkbox {
  width: 14px;
  height: 14px;
  border-radius: 999px;
  background: transparent;
  border: 2px solid var(--v2-line);;
  color: var(--v2-muted);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
  flex-shrink: 0;
  padding: 0;
}

.subtask-checkbox:hover {
  border-color: color-mix(in srgb, var(--focus-color) 50%, transparent);
}

.subtask-checkbox.checked {
  border-color: color-mix(in srgb, var(--focus-color) 60%, transparent);
  background: color-mix(in srgb, var(--focus-color) 20%, transparent);
  color: var(--focus-color);
}

.subtask-title {
  flex: 1;
  font-size: 12px;
  color: var(--v2-secondary);
  line-height: 1.35;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.subtask-title.line-through {
  text-decoration: line-through;
  color: var(--v2-muted);
}

.subtask-play-btn {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: transparent;
  border: 1px solid var(--v2-line);;
  color: var(--v2-muted);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s;
  flex-shrink: 0;
  padding: 0;
  opacity: 0;
}

.subtask-row:hover .subtask-play-btn {
  opacity: 1;
}

.subtask-play-btn:hover {
  background: color-mix(in srgb, var(--focus-color) 15%, transparent);
  border-color: color-mix(in srgb, var(--focus-color) 30%, transparent);
  color: var(--focus-color);
}

.subtask-play-btn.active {
  opacity: 1;
  background: color-mix(in srgb, var(--focus-color) 20%, transparent);
  border-color: color-mix(in srgb, var(--focus-color) 40%, transparent);
  color: var(--focus-color);
}

/* Load more button */
.load-more-btn {
  display: block;
  width: 100%;
  padding: 10px;
  border-radius: 8px;
  background: var(--ui-well);
  border: 1px dashed var(--v2-line);;
  color: var(--v2-muted);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  transition: all 0.2s;
  flex-shrink: 0;
}

.load-more-btn:hover {
  background: var(--ui-well);
  border-color: var(--v2-muted);
  color: var(--v2-secondary);
}

/* Completed section */
.completed-section {
  margin-top: 12px;
  flex-shrink: 0;
}

.completed-header {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px var(--bento-content-inset);
  background: transparent;
  border: none;
  color: var(--v2-muted);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: color 0.2s;
  font-family: inherit;
  width: 100%;
  text-align: left;
}

.completed-header:hover {
  color: var(--v2-secondary);
}

.completed-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

/* Context menu — unified with MemoEditor context menu */
.context-menu {
  position: fixed;
  z-index: 2000;
  min-width: 148px;
  padding: 5px;
  border-radius: 12px;
  background: var(--v2-popover);
  border: 1px solid var(--v2-line);
  box-shadow: 0 12px 28px var(--v2-shadow), inset 0 1px 0 var(--v2-specular);
  font-family: var(--font-ui);
  font-size: 12.5px;
  color: var(--v2-ink);
  user-select: none;
}

.context-menu-item {
  display: block;
  width: 100%;
  padding: 7px 11px;
  border-radius: 7px;
  background: transparent;
  border: none;
  color: var(--v2-ink);
  font-size: 12.5px;
  line-height: 1.35;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease;
  font-family: var(--font-ui);
  text-align: left;
}

.context-menu-item:hover {
  background: var(--ui-hover);
  color: var(--v2-ink);
}

.context-menu-item.danger {
  color: var(--v2-danger, var(--alert-color));
}

.context-menu-item.danger:hover {
  background: color-mix(in srgb, var(--v2-danger, var(--alert-color)) 14%, transparent);
  color: var(--v2-danger, var(--alert-color));
}

.context-menu-item.flex-item {
  display: flex;
  align-items: center;
  gap: 8px;
}

.context-menu-item.submenu-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.context-menu-item-with-submenu {
  position: relative;
}

.context-sub-menu {
  position: absolute;
  left: 100%;
  top: -5px;
  min-width: 144px;
  padding: 5px;
  border-radius: 12px;
  background: var(--v2-popover);
  border: 1px solid var(--v2-line);
  box-shadow: 0 12px 28px var(--v2-shadow), inset 0 1px 0 var(--v2-specular);
  font-family: var(--font-ui);
  display: none;
  z-index: 2010;
  margin-left: 5px;
}

.context-sub-menu.pos-left {
  left: auto;
  right: 100%;
  margin-left: 0;
  margin-right: 5px;
}

.context-menu-item-with-submenu:hover .context-sub-menu {
  display: block;
}

.context-menu-divider {
  height: 1px;
  background: var(--v2-line);
  margin: 5px 6px;
}

.submenu-arrow {
  opacity: 0.4;
  font-size: 11px;
  line-height: 1;
}

.context-menu-text {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Collapse transition */
.collapse-enter-active,
.collapse-leave-active {
  transition: all 0.2s ease;
  overflow: hidden;
}

.collapse-enter-from,
.collapse-leave-to {
  opacity: 0;
  max-height: 0;
}

.collapse-enter-to,
.collapse-leave-from {
  max-height: 1000px;
}

/* Categories Dropdown Container */
.tabs-dropdown-container {
  position: relative;
  flex-shrink: 0;
  display: flex;
  align-items: center;
}

.dropdown-trigger {
  position: relative;
  transition: transform 0.2s ease, background 0.2s ease, border-color 0.2s ease;
}

.dropdown-trigger:hover {
  transform: translateY(0.5px);
}

.dropdown-trigger.active {
  background: color-mix(in srgb, var(--focus-color) 15%, transparent);
  border-color: color-mix(in srgb, var(--focus-color) 40%, transparent);
  color: var(--focus-color);
  transform: rotate(180deg);
}

/* Dropdown Menu */
.tabs-dropdown-menu {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  width: 140px;
  background: var(--v2-popover);
  border: 1px solid var(--v2-line);
  border-radius: 10px;
  padding: 5px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  box-shadow: 0 12px 28px var(--v2-shadow);
  z-index: 1000;
  transform-origin: top right;
  animation: dropdown-fade-in 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes dropdown-fade-in {
  from {
    opacity: 0;
    transform: translate3d(0, -4px, 0);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}

.tabs-dropdown-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 7px 10px;
  border-radius: 6px;
  background: transparent;
  border: none;
  color: var(--v2-secondary);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
  white-space: nowrap;
}

.tabs-dropdown-item:hover {
  background: var(--ui-well);
  color: var(--v2-ink);
  padding-left: 12px; /* Subtle hover slide-in micro-animation */
}

.tabs-dropdown-item.active {
  background: color-mix(in srgb, var(--focus-color) 12%, transparent);
  color: var(--focus-color);
  font-weight: 600;
}

.tabs-drop-left {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex: 1;
}

.tabs-drop-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: 1;
}

.tabs-drop-count {
  font-size: 9px;
  padding: 1.5px 5px;
  border-radius: 10px;
  background: var(--ui-well);
  color: var(--v2-muted);
  font-weight: 600;
  transition: all 0.15s ease;
  flex-shrink: 0;
}

.tabs-dropdown-item:hover .tabs-drop-count {
  background: var(--ui-hover);
  color: var(--v2-ink);
}

.tabs-dropdown-item.active .tabs-drop-count {
  background: color-mix(in srgb, var(--focus-color) 20%, transparent);
  color: var(--focus-color);
}

/* Completed tab: batch toolbar */
.batch-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px var(--bento-inset);
  border-bottom: 1px solid var(--v2-line);;
  flex-shrink: 0;
}

.batch-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.batch-right {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.batch-select-all {
  width: 16px;
  height: 16px;
  border-radius: 5px;
  background: transparent;
  border: 1.5px solid var(--v2-line);;
  color: var(--v2-muted);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
  flex-shrink: 0;
  padding: 0;
}

.batch-select-all:hover {
  border-color: var(--focus-color);
  background: color-mix(in srgb, var(--focus-color) 15%, transparent);
  color: var(--focus-color);
}

.batch-select-all.checked {
  border-color: color-mix(in srgb, var(--focus-color) 70%, transparent);
  background: color-mix(in srgb, var(--focus-color) 25%, transparent);
  color: var(--focus-color);
}

.batch-select-all.partial {
  border-color: color-mix(in srgb, var(--focus-color) 70%, transparent);
  background: color-mix(in srgb, var(--focus-color) 10%, transparent);
  color: var(--focus-color);
}

.batch-select-all .partial-bar {
  width: 8px;
  height: 2px;
  background: var(--focus-color);
  border-radius: 1px;
  display: block;
}

.batch-hint {
  font-size: 11px;
  color: var(--v2-muted);
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.batch-hint:hover {
  color: var(--v2-secondary);
}

.batch-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border-radius: 6px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line);;
  color: var(--v2-secondary);
  font-size: 11px;
  font-family: inherit;
  cursor: pointer;
  transition: all 0.15s;
  white-space: nowrap;
}

.batch-btn:hover {
  background: var(--ui-well);
  border-color: var(--v2-muted);
  color: var(--v2-ink);
}

.batch-btn.restore {
  color: var(--break-color);
  border-color: color-mix(in srgb, var(--break-color) 25%, var(--v2-line));
}

.batch-btn.restore:hover {
  background: color-mix(in srgb, var(--break-color) 15%, transparent);
  border-color: color-mix(in srgb, var(--break-color) 35%, transparent);
  color: var(--break-color);
}

.batch-btn.danger {
  color: rgba(248, 113, 113, 0.8);
  border-color: rgba(248, 113, 113, 0.15);
}

.batch-btn.danger:hover {
  background: color-mix(in srgb, var(--alert-color) 12%, transparent);
  border-color: color-mix(in srgb, var(--alert-color) 36%, transparent);
  color: var(--alert-color);
}

.batch-btn.subtle {
  background: transparent;
  border-color: transparent;
  color: var(--v2-muted);
}

.batch-btn.subtle:hover {
  background: var(--ui-well);
  color: var(--v2-ink);
}

.batch-btn.subtle.danger:hover {
  background: color-mix(in srgb, var(--alert-color) 10%, transparent);
  color: var(--alert-color);
}

/* Selected card highlight */
.task-card.is-selected {
  background: color-mix(in srgb, var(--v2-accent) 10%, var(--v2-surface));
  border-color: color-mix(in srgb, var(--v2-accent) 36%, transparent);
}

/* Batch-select checkbox beside each completed task */
.batch-checkbox {
  width: 14px;
  height: 14px;
  border-radius: 4px;
  border-width: 1.5px;
  margin-right: -2px;
}

.batch-checkbox.checked {
  border-color: color-mix(in srgb, var(--focus-color) 70%, transparent);
  background: color-mix(in srgb, var(--focus-color) 25%, transparent);
  color: var(--focus-color);
}
</style>
