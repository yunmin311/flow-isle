<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import CompanionScene from '../components/CompanionScene.vue'
import StatNumber from '../components/StatNumber.vue'
import PixelSceneStrip from '../components/PixelSceneStrip.vue'
import { useSettings } from '../composables/useSettings'
import { triggerPixelBurstFromEvent } from '../utils/pixelSpark'
import { useAchievements, type Achievement } from '../composables/useAchievements'
import {
  ALBUM_MINUTES,
  COMPANION_FRAMES,
  approvedCompanionActions,
  collectCompanionPicture,
  companionAnimals,
  companionBackgrounds,
  companionPremiumBackgrounds,
  companionDisplayName,
  companionRecord,
  effectiveBackgroundId,
  effectiveBackgroundItem,
  effectiveBackgroundName,
  effectiveBackgroundUrl,
  effectiveFrameId,
  effectiveFrameSpec,
  equipBackground,
  equipFrame,
  getCompanionStage,
  getMilestoneBackgroundInfo,
  isBackgroundUnlockedFor,
  isFrameUnlocked,
  pinCompanionBadge,
  pinnedBadgeId,
  pinnedBadgeUrl,
  redeemBackground,
  resetBackground,
  selectCompanion,
  selectedCompanion,
  setCompanionNickname,
  useCompanion,
  type CompanionAnimal,
  type CompanionBackgroundCategory,
  type CompanionBackgroundItem,
  type CompanionFrameSpec,
} from '../composables/useCompanion'

const { availableFocusPoints, achievementStarlightBonus } = useCompanion()
const { resolvedColorMode } = useSettings()
const {
  achievements,
  unlockedCount: milestoneUnlockedCount,
  totalCount: milestoneTotalCount,
  unlockedMilestoneWhispers,
} = useAchievements()

const companionExpanded = ref(false)
const showScene = ref(true)
const chooser = ref<HTMLDialogElement | null>(null)
const chooserTrigger = ref<HTMLButtonElement | null>(null)
const family = ref<'all' | 'cat' | 'dog' | 'fox' | 'other'>('all')

// 背景兑换与搭配面板
const bgDialogOpen = ref(false)
const bgDialog = ref<HTMLDialogElement | null>(null)
const bgTrigger = ref<HTMLButtonElement | null>(null)
const bgCategory = ref<'all' | CompanionBackgroundCategory>('all')
const bgFeedback = ref<string | null>(null)
let bgFeedbackTimer: number | null = null

const bgCategories = [
  { id: 'all', label: '全部场景' },
  { id: 'premium', label: '✦ 高级动态' },
  { id: 'indoor', label: '暖室室内' },
  { id: 'outdoor', label: '自然户外' },
  { id: 'night', label: '星夜氛围' },
] as const

const visibleBackgrounds = computed(() =>
  bgCategory.value === 'all'
    ? companionBackgrounds
    : companionBackgrounds.filter(b => b.category === bgCategory.value),
)

const currentBgItem = computed(() => effectiveBackgroundItem(activeId.value))
const currentBgId = computed(() => effectiveBackgroundId(activeId.value))
const currentBgName = computed(() => effectiveBackgroundName(activeId.value))
const hasCustomBg = computed(() => currentBgId.value !== activeId.value)
const currentFrameId = computed(() => effectiveFrameId(activeId.value))
const currentPinnedBadgeId = computed(() => pinnedBadgeId(activeId.value))
const currentPinnedBadgeUrl = computed(() => pinnedBadgeUrl(selectedCompanion.value))
const currentPinnedAchievement = computed<Achievement | null>(() => {
  const id = currentPinnedBadgeId.value
  if (!id) return null
  return achievements.value.find(a => a.id === id) ?? null
})

function showWhisper(text: string, duration = 2600) {
  petWhisper.value = text
  if (petWhisperTimer !== null) window.clearTimeout(petWhisperTimer)
  petWhisperTimer = window.setTimeout(() => {
    petWhisper.value = null
  }, duration)
}

function handleSelectFrame(frame: CompanionFrameSpec, event: MouseEvent) {
  if (!isFrameUnlocked(frame.id)) {
    showWhisper(frame.unlockHint, 2800)
    return
  }
  equipFrame(activeId.value, frame.id)
  showScene.value = true
  triggerPixelBurstFromEvent(event, frame.id === 'classic' ? 'accent' : 'gold', frame.id === 'classic' ? 5 : 9)
  showWhisper(frame.id === 'classic' ? '已恢复素净纪念相框' : `✦ 换上了「${frame.name}」装裱`)
}

function handleToggleBadgePin(ach: Achievement, event: MouseEvent) {
  if (ach.unlockedAt === null) {
    const remain = Math.max(1, ach.target - ach.progress)
    const unit = ach.id.startsWith('star-') ? '个番茄' : ach.id.startsWith('streak-') ? '天连续专注' : '次达成'
    showWhisper(`还差 ${remain} ${unit}即可解锁「${ach.name}」`, 2800)
    return
  }
  const isAlreadyPinned = currentPinnedBadgeId.value === ach.id
  if (isAlreadyPinned) {
    pinCompanionBadge(activeId.value, null)
    triggerPixelBurstFromEvent(event, 'accent', 5)
    showWhisper(`已取下「${ach.name}」印记`)
    return
  }
  if (pinCompanionBadge(activeId.value, ach.id)) {
    showScene.value = true
    triggerPixelBurstFromEvent(event, 'gold', 11)
    showWhisper(`✦ 为 ${displayName.value} 戴上「${ach.name}」印记！`, 2800)
  }
}

function viewedPinnedBadgeName(animal: CompanionAnimal): string {
  const id = pinnedBadgeId(animal.id)
  if (!id) return ''
  return achievements.value.find(a => a.id === id)?.name ?? ''
}

async function openBgDialog(initialCategory?: 'all' | CompanionBackgroundCategory) {
  if (initialCategory) bgCategory.value = initialCategory
  bgDialogOpen.value = true
  bgFeedback.value = null
  await nextTick()
  bgDialog.value?.showModal()
}

function closeBgDialog() {
  bgDialog.value?.close()
}

function bgDialogClosed() {
  bgDialogOpen.value = false
  bgTrigger.value?.focus({ preventScroll: true })
}

function flashBgFeedback(msg: string) {
  bgFeedback.value = msg
  if (bgFeedbackTimer !== null) window.clearTimeout(bgFeedbackTimer)
  bgFeedbackTimer = window.setTimeout(() => {
    bgFeedback.value = null
    bgFeedbackTimer = null
  }, 2600)
}

function handleSelectBackground(bg: CompanionBackgroundItem, event: MouseEvent) {
  const animalId = activeId.value
  if (isBackgroundUnlockedFor(animalId, bg.id)) {
    equipBackground(animalId, bg.id)
    showScene.value = true
    triggerPixelBurstFromEvent(event, 'accent', 6)
    flashBgFeedback(`已换上「${bg.name}」背景`)
    return
  }
  const balance = availableFocusPoints.value
  if (balance < bg.cost) {
    const gap = bg.cost - balance
    flashBgFeedback(`还差 ${gap} 星光（再专注 ${gap} 分钟即可兑换）`)
    return
  }
  if (redeemBackground(bg.id, balance)) {
    equipBackground(animalId, bg.id)
    showScene.value = true
    triggerPixelBurstFromEvent(event, 'gold', 12)
    flashBgFeedback(`✦ 已兑换并换上「${bg.name}」`)
  }
}

function handleResetBackground(event: MouseEvent) {
  resetBackground(activeId.value)
  showScene.value = true
  triggerPixelBurstFromEvent(event, 'accent', 5)
  flashBgFeedback('已恢复伙伴默认背景')
}

const families = [
  { id: 'all', label: '全部动物' },
  { id: 'cat', label: '猫咪' },
  { id: 'dog', label: '狗狗' },
  { id: 'fox', label: '狐狸' },
  { id: 'other', label: '高级背景' },
] as const

async function openChooser() {
  companionExpanded.value = true
  await nextTick()
  chooser.value?.showModal()
}

function closeChooser() {
  chooser.value?.close()
}

function chooserClosed() {
  companionExpanded.value = false
  chooserTrigger.value?.focus({ preventScroll: true })
}

const visibleAnimals = computed(() =>
  family.value === 'all'
    ? companionAnimals
    : family.value === 'other'
      ? []
      : companionAnimals.filter(c => c.family === family.value),
)

const activeId = computed(() => selectedCompanion.value.id)
const record = computed(() => companionRecord(activeId.value))
const stage = computed(() => getCompanionStage(record.value.minutes, record.value.collectedAt))

const COURTYARD_STAGE_LEVELS: Record<string, number> = {
  new: 0,
  growing: 1,
  familiar: 1,
  album: 2,
  close: 2,
  bonded: 3,
}

const courtyardStageLevel = computed(() => COURTYARD_STAGE_LEVELS[stage.value.tier] ?? 1)
const ready = computed(() => record.value.minutes >= ALBUM_MINUTES)
const remaining = computed(() => Math.max(0, Math.ceil(ALBUM_MINUTES - record.value.minutes)))

const savedCompanions = computed(() =>
  companionAnimals.filter(c => Boolean(companionRecord(c.id).collectedAt)),
)

const dateLabel = (at: number | null) =>
  at ? new Date(at).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' }) : ''

const announcement = ref('')
const viewer = ref<HTMLDialogElement | null>(null)
const viewed = ref<CompanionAnimal | null>(null)
let viewerTrigger: HTMLElement | null = null

function viewPicture(animal: CompanionAnimal, event: MouseEvent) {
  viewed.value = animal
  viewerTrigger = event.currentTarget as HTMLElement
  void nextTick(() => viewer.value?.showModal())
}

function closeViewer() {
  viewer.value?.close()
}

function viewerClosed() {
  viewerTrigger?.focus({ preventScroll: true })
}

const collectedStatus = ref<HTMLElement | null>(null)
const displayName = computed(() => companionDisplayName(selectedCompanion.value))
const courtyardCaption = computed(() =>
  `${displayName.value}的庭院 · 已陪伴 ${record.value.minutes} 分钟 · ${stage.value.label}`,
)

// 小动物自定义命名
const editingName = ref(false)
const nicknameDraft = ref('')
const nicknameInputRef = ref<HTMLInputElement | null>(null)

function startRenameCompanion() {
  nicknameDraft.value = record.value.nickname ?? ''
  editingName.value = true
  void nextTick(() => nicknameInputRef.value?.focus())
}

function commitRenameCompanion() {
  if (!editingName.value) return
  setCompanionNickname(activeId.value, nicknameDraft.value)
  editingName.value = false
}

function cancelRenameCompanion() {
  editingName.value = false
}

// 轻触陪伴动物：像素轻跳 + 暖心气泡
const petHopping = ref(false)
const petWhisper = ref<string | null>(null)
let petHopTimer: number | null = null
let petWhisperTimer: number | null = null
let petCount = 0

const FAMILY_WHISPERS: Record<'cat' | 'dog' | 'fox', string[]> = {
  cat: ['呼噜呼噜~', '蹭了蹭你的手', '蜷在暖光里陪你'],
  dog: ['摇了摇尾巴!', '乖乖等你专注', '耳朵竖起来啦'],
  fox: ['竖起耳朵听着呢', '尾巴轻轻扫过', '陪你守着这一轮'],
}

const SECRET_COMBO_WHISPERS: Record<'cat' | 'dog' | 'fox', string> = {
  cat: '✦ 呼噜声开到最大啦 · 今天也要温柔对待自己',
  dog: '✦ 转了三圈决定把今天的好运分你一半！',
  fox: '✦ 偷偷藏了一颗像素星星送给你',
}

let rapidPetCombo = 0
let rapidPetTimer: number | null = null

function petCompanion(event?: MouseEvent) {
  petCount += 1
  rapidPetCombo += 1
  if (rapidPetTimer !== null) window.clearTimeout(rapidPetTimer)
  rapidPetTimer = window.setTimeout(() => {
    rapidPetCombo = 0
    rapidPetTimer = null
  }, 3000)

  const fam = selectedCompanion.value.family
  const hour = new Date().getHours()
  if (rapidPetCombo >= 5) {
    // 连续轻拍 5 次彩蛋
    rapidPetCombo = 0
    petWhisper.value = SECRET_COMBO_WHISPERS[fam]
    triggerPixelBurstFromEvent(event, 'gold', 14)
  } else if ((hour >= 23 || hour < 5) && petCount % 3 === 0) {
    // 深夜守夜彩蛋
    petWhisper.value = '✦ 夜深了，星光和我都陪着你，别忘了早点休息'
    triggerPixelBurstFromEvent(event, 'gold', 9)
  } else if (currentPinnedAchievement.value && petCount % 4 === 0) {
    // 佩戴里程碑印记专属回应
    petWhisper.value = currentPinnedAchievement.value.whisperBonus
      || `✦ 戴着「${currentPinnedAchievement.value.name}」印记，今天也要发光！`
    triggerPixelBurstFromEvent(event, 'gold', 9)
  } else {
    const milestonePool = unlockedMilestoneWhispers.value
    const pool = milestonePool.length > 0 ? [...FAMILY_WHISPERS[fam], ...milestonePool] : FAMILY_WHISPERS[fam]
    petWhisper.value = pool[petCount % pool.length]
    triggerPixelBurstFromEvent(event, 'gold', 7)
  }

  petHopping.value = true
  if (petHopTimer !== null) window.clearTimeout(petHopTimer)
  if (petWhisperTimer !== null) window.clearTimeout(petWhisperTimer)
  petHopTimer = window.setTimeout(() => { petHopping.value = false }, 460)
  petWhisperTimer = window.setTimeout(() => { petWhisper.value = null }, 2600)
}

onBeforeUnmount(() => {
  if (petHopTimer !== null) window.clearTimeout(petHopTimer)
  if (petWhisperTimer !== null) window.clearTimeout(petWhisperTimer)
  if (rapidPetTimer !== null) window.clearTimeout(rapidPetTimer)
  if (bgFeedbackTimer !== null) window.clearTimeout(bgFeedbackTimer)
})

watch(activeId, () => {
  announcement.value = ''
  showScene.value = true
  editingName.value = false
  petWhisper.value = null
})

async function collect(event?: MouseEvent) {
  collectCompanionPicture(activeId.value)
  triggerPixelBurstFromEvent(event, 'gold', 10)
  announcement.value = '纪念画已收进相册'
  await nextTick()
  collectedStatus.value?.focus({ preventScroll: true })
}
</script>

<template>
  <div class="companion-panel">
    <div class="companion-heading">
      <div class="companion-current">
        <span class="companion-avatar-tile">
          <img :src="selectedCompanion.sitUrl" alt="" width="36" height="36" class="heading-sprite" />
        </span>
        <div class="companion-title-col">
          <p>正在陪伴 · {{ stage.label }}<template v-if="record.nickname"> · {{ selectedCompanion.name }}</template></p>
          <div v-if="editingName" class="rename-row">
            <input
              ref="nicknameInputRef"
              v-model="nicknameDraft"
              class="nickname-input"
              maxlength="16"
              :placeholder="selectedCompanion.name"
              @keydown.enter.prevent="commitRenameCompanion"
              @keydown.esc.prevent="cancelRenameCompanion"
              @blur="commitRenameCompanion"
            />
          </div>
          <div v-else class="companion-name-row">
            <h2>{{ displayName }}</h2>
            <button
              type="button"
              class="rename-companion-btn"
              title="给伙伴起个名字"
              aria-label="给伙伴起个名字"
              @click="startRenameCompanion"
            >
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">
                <path d="M11 2.25l2.75 2.75L6 12.75H3.25V10L11 2.25z" />
                <line x1="9" y1="13.75" x2="14" y2="13.75" />
              </svg>
            </button>
          </div>
        </div>
      </div>
      <button
        ref="chooserTrigger"
        class="quiet-button"
        :aria-expanded="companionExpanded"
        aria-haspopup="dialog"
        aria-controls="companion-options"
        @click="openChooser"
      >
        换一位
      </button>
    </div>

    <div class="collection-preview">
      <div class="collection-visual">
        <button
          type="button"
          class="collection-art-frame"
          :class="{ 'is-hopping': petHopping }"
          :title="`轻拍 ${displayName}`"
          @click="petCompanion($event)"
        >
          <div class="collection-art">
            <CompanionScene
              :name="displayName"
              :background-url="effectiveBackgroundUrl(selectedCompanion)"
              :portrait-url="selectedCompanion.portraitUrl"
              :placement="selectedCompanion.placement"
              :family="selectedCompanion.family"
              :hopping="petHopping"
              :effect="currentBgItem.effect"
              :stage-tier="stage.tier"
              :badge-url="currentPinnedBadgeUrl"
              :frame-style="currentFrameId"
              :mode="showScene ? 'scene' : 'detail'"
              :size="216"
            />
          </div>
          <transition name="whisper-pop">
            <span v-if="petWhisper" class="pet-whisper">{{ petWhisper }}</span>
          </transition>
        </button>
        <div class="visual-tools">
          <button class="text-button" :aria-pressed="!showScene" @click="showScene = !showScene">
            {{ showScene ? '查看立绘' : '查看场景' }}
          </button>
          <button
            ref="bgTrigger"
            type="button"
            class="text-button bg-wardrobe-btn"
            :aria-expanded="bgDialogOpen"
            aria-haspopup="dialog"
            @click="openBgDialog()"
          >
            {{ currentBgItem.premium ? '✦ ' : '' }}更换背景 · {{ currentBgName }}
          </button>
        </div>
        <div class="frame-strip" role="group" aria-label="纪念相框装裱">
          <span class="frame-strip-label">相框</span>
          <div class="frame-pills">
            <button
              v-for="frame in COMPANION_FRAMES"
              :key="frame.id"
              type="button"
              class="frame-pill"
              :class="{
                active: currentFrameId === frame.id,
                locked: !isFrameUnlocked(frame.id),
              }"
              :title="isFrameUnlocked(frame.id) ? `切换「${frame.name}」` : frame.unlockHint"
              @click="handleSelectFrame(frame, $event)"
            >
              <span v-if="!isFrameUnlocked(frame.id)" class="frame-lock-dot" aria-hidden="true" />
              <span>{{ frame.name.replace('框', '') }}</span>
            </button>
          </div>
        </div>
      </div>

      <div class="collection-copy">
        <h3>{{ record.collectedAt ? '已经收藏' : ready ? '可以收藏了' : '一起度过的时间' }}</h3>
        <p class="companion-time">
          <StatNumber :value="Math.floor(record.minutes)" :size="24" inline class="companion-pixel-mins" />
          <span class="companion-time-unit">分钟</span>
        </p>
        <p class="hint collection-status">
          {{
            record.collectedAt
              ? `${dateLabel(record.collectedAt)} · 收进相册`
              : ready
                ? '把这段陪伴留在相册里。'
                : record.minutes
                  ? `再专注 ${remaining} 分钟，收藏这幅场景。`
                  : '从下一次专注开始记录。'
          }}
        </p>
        <div class="stage-meter" aria-hidden="true">
          <div class="stage-bar"><span :style="{ width: `${stage.progressPercent}%` }" /></div>
          <span class="stage-caption">
            {{
              stage.nextLabel
                ? `下一阶段「${stage.nextLabel}」还差 ${stage.remainingMinutes} 分钟`
                : '已完成全部陪伴成长阶段'
            }}
          </span>
        </div>
        <button v-if="ready && !record.collectedAt" class="collect-button" @click="collect($event)">收进相册</button>
        <span
          v-else-if="record.collectedAt"
          ref="collectedStatus"
          class="collected-label"
          tabindex="-1"
        >
          ✓ 已收藏
        </span>
        <span v-else class="collection-rule">每幅场景记录 2 小时陪伴 · 伙伴始终完整</span>
      </div>
    </div>

    <p class="sr-only" role="status" aria-live="polite">{{ announcement }}</p>

    <dialog
      ref="chooser"
      id="companion-options"
      class="companion-chooser"
      aria-labelledby="chooser-title"
      @close="chooserClosed"
      @keydown.esc.stop
      @click="($event.target === chooser) && closeChooser()"
    >
      <template v-if="companionExpanded">
        <div class="chooser-header">
          <h3 id="chooser-title">选择陪伴</h3>
          <button class="quiet-button chooser-close" @click="closeChooser">完成</button>
        </div>
        <p class="choice-note">选一位陪你专注</p>
        <div
          class="family-filters"
          role="group"
          aria-label="图案分类"
          :style="{ '--seg-count': families.length, '--seg-index': Math.max(0, families.findIndex(f => f.id === family)) }"
        >
          <span class="filter-pixel-thumb" aria-hidden="true" />
          <button
            v-for="item in families"
            :key="item.id"
            :aria-pressed="family === item.id"
            @click="family = item.id"
          >
            {{ item.label }}
          </button>
        </div>
        <div class="chooser-content">
          <div v-if="family !== 'other'" class="companion-grid" role="group" aria-label="选择陪伴动物">
            <button
              v-for="animal in visibleAnimals"
              :key="animal.id"
              type="button"
              class="companion-option"
              :aria-pressed="activeId === animal.id"
              :aria-label="animal.name"
              @click="selectCompanion(animal.id)"
            >
              <CompanionScene
                :name="animal.name"
                :background-url="effectiveBackgroundUrl(animal)"
                :portrait-url="animal.portraitUrl"
                :placement="animal.placement"
                mode="scene"
                :size="72"
              />
              <span class="option-name">{{ animal.name }}</span>
              <span class="option-mins">{{ Math.floor(companionRecord(animal.id).minutes) }} 分</span>
              <span class="companion-check" aria-hidden="true">{{ activeId === animal.id ? '✓' : '' }}</span>
            </button>
          </div>
          <div v-else class="companion-grid" role="group" aria-label="高级动态背景">
            <button
              v-for="bg in companionPremiumBackgrounds"
              :key="bg.id"
              type="button"
              class="companion-option bg-option"
              :class="{
                'is-locked': !isBackgroundUnlockedFor(activeId, bg.id),
                'can-afford': !isBackgroundUnlockedFor(activeId, bg.id) && availableFocusPoints >= bg.cost,
              }"
              :aria-pressed="currentBgId === bg.id"
              @click="handleSelectBackground(bg, $event)"
            >
              <div class="bg-thumb-wrap">
                <img :src="bg.url" :alt="bg.name" width="72" height="72" class="bg-thumb-img" />
                <span v-if="getMilestoneBackgroundInfo(bg.id)?.unlocked" class="bg-tag milestone">✦ 里程碑赠</span>
                <span v-else-if="isBackgroundUnlockedFor(activeId, bg.id)" class="bg-tag owned">✦ 动态</span>
                <span v-else class="bg-tag cost">✦ {{ bg.cost }}</span>
              </div>
              <span class="option-name bg-option-name">{{ bg.name }}</span>
              <span class="option-mins">
                {{
                  currentBgId === bg.id
                    ? '正在使用'
                    : isBackgroundUnlockedFor(activeId, bg.id)
                      ? `${bg.effectLabel} · 点击换上`
                      : getMilestoneBackgroundInfo(bg.id)
                        ? `${bg.effectLabel} · ${getMilestoneBackgroundInfo(bg.id)?.hint}或 ${bg.cost} ✦`
                        : `${bg.effectLabel} · 需 ${bg.cost} 星光`
                }}
              </span>
              <span class="companion-check" aria-hidden="true">{{ currentBgId === bg.id ? '✓' : '' }}</span>
            </button>
          </div>
        </div>
        <p class="chooser-note">
          <template v-if="family === 'other'">
            {{ bgFeedback || `当前可用 ✦ ${availableFocusPoints} 星光 · 点击高级动态背景可为「${displayName}」兑换或立即替换` }}
          </template>
          <template v-else>
            {{ selectedCompanion.name }} · 已选中<br />
            专注中更换，本轮仍记给开始时的伙伴
          </template>
        </p>
      </template>
    </dialog>

    <dialog
      ref="bgDialog"
      id="companion-backgrounds"
      class="companion-chooser"
      aria-labelledby="bg-dialog-title"
      @close="bgDialogClosed"
      @keydown.esc.stop
      @click="($event.target === bgDialog) && closeBgDialog()"
    >
      <template v-if="bgDialogOpen">
        <div class="chooser-header">
          <div class="bg-header-title">
            <h3 id="bg-dialog-title">场景背景</h3>
            <span class="focus-points-pill" title="累计专注 1 分钟 = 1 星光，用于兑换其他伙伴的场景背景">
              ✦ {{ availableFocusPoints }} 星光
            </span>
          </div>
          <button class="quiet-button chooser-close" @click="closeBgDialog">完成</button>
        </div>
        <p class="choice-note">
          每专注 1 分钟获 1 星光 · 解锁里程碑额外赠星光与限定动态背景
          <template v-if="achievementStarlightBonus > 0">（已领里程碑 +{{ achievementStarlightBonus }} ✦）</template>
        </p>
        <div
          class="family-filters"
          role="group"
          aria-label="背景分类"
          :style="{ '--seg-count': bgCategories.length, '--seg-index': Math.max(0, bgCategories.findIndex(c => c.id === bgCategory)) }"
        >
          <span class="filter-pixel-thumb" aria-hidden="true" />
          <button
            v-for="item in bgCategories"
            :key="item.id"
            :aria-pressed="bgCategory === item.id"
            @click="bgCategory = item.id"
          >
            {{ item.label }}
          </button>
        </div>
        <div class="chooser-content">
          <div class="companion-grid" role="group" aria-label="选择或兑换场景背景">
            <button
              v-for="bg in visibleBackgrounds"
              :key="bg.id"
              type="button"
              class="companion-option bg-option"
              :class="{
                'is-locked': !isBackgroundUnlockedFor(activeId, bg.id),
                'can-afford': !isBackgroundUnlockedFor(activeId, bg.id) && availableFocusPoints >= bg.cost,
              }"
              :aria-pressed="currentBgId === bg.id"
              :aria-label="bg.name"
              @click="handleSelectBackground(bg, $event)"
            >
              <div class="bg-thumb-wrap">
                <img :src="bg.url" :alt="bg.name" width="72" height="72" class="bg-thumb-img" />
                <span v-if="bg.id === activeId" class="bg-tag default">默认</span>
                <span v-else-if="getMilestoneBackgroundInfo(bg.id)?.unlocked" class="bg-tag milestone">✦ 里程碑赠</span>
                <span v-else-if="isBackgroundUnlockedFor(activeId, bg.id)" class="bg-tag owned">{{ bg.premium ? '✦ 动态' : '已拥有' }}</span>
                <span v-else class="bg-tag cost">✦ {{ bg.cost }}</span>
              </div>
              <span class="option-name bg-option-name">{{ bg.name }}</span>
              <span class="option-mins">
                {{
                  currentBgId === bg.id
                    ? '正在使用'
                    : isBackgroundUnlockedFor(activeId, bg.id)
                      ? (bg.effectLabel ? `${bg.effectLabel} · 替换` : '点击替换')
                      : availableFocusPoints >= bg.cost
                        ? (bg.effectLabel ? `${bg.effectLabel} · 兑换` : '点击兑换')
                        : getMilestoneBackgroundInfo(bg.id)
                          ? `${getMilestoneBackgroundInfo(bg.id)?.hint}赠 / ${bg.cost} ✦`
                          : `${bg.effectLabel ? bg.effectLabel + ' · ' : ''}需 ${bg.cost} 分`
                }}
              </span>
              <span class="companion-check" aria-hidden="true">{{ currentBgId === bg.id ? '✓' : '' }}</span>
            </button>
          </div>
        </div>
        <div class="chooser-note bg-chooser-footer">
          <span class="bg-footer-msg">
            {{ bgFeedback || `${displayName} · 当前场景「${currentBgName}」` }}
          </span>
          <button
            v-if="hasCustomBg"
            type="button"
            class="quiet-button bg-reset-btn"
            @click="handleResetBackground($event)"
          >
            恢复默认
          </button>
        </div>
      </template>
    </dialog>

    <section class="milestone-vault" aria-label="伙伴里程碑印记">
      <div class="album-heading milestone-heading">
        <div class="milestone-title-group">
          <h3>里程碑印记</h3>
          <span class="milestone-count">{{ milestoneUnlockedCount }} / {{ milestoneTotalCount }}</span>
        </div>
        <span class="milestone-starlight-pill" title="解锁里程碑自动赠送星光，可直接用于兑换伙伴动态场景背景">
          {{ achievementStarlightBonus > 0 ? `✦ 已领 +${achievementStarlightBonus} 星光` : `✦ 可用 ${availableFocusPoints} 星光` }}
        </span>
      </div>
      <p class="milestone-sub">
        解锁里程碑即自动赠送星光、限定动态场景、纪念相框与专属台词；已达成的印记可佩戴到「{{ displayName }}」场景中。
      </p>
      <div class="milestone-grid">
        <button
          v-for="ach in achievements"
          :key="ach.id"
          type="button"
          class="milestone-card"
          :class="{
            unlocked: ach.unlockedAt !== null,
            pinned: currentPinnedBadgeId === ach.id,
          }"
          :title="`${ach.name}：${ach.description}（${ach.rewardLabel}）`"
          @click="handleToggleBadgePin(ach, $event)"
        >
          <span class="milestone-sprite-well">
            <img
              v-if="selectedCompanion.badges[ach.id]"
              :src="selectedCompanion.badges[ach.id]"
              :alt="ach.name"
              width="30"
              height="30"
              class="milestone-badge-img"
            />
            <span v-else class="milestone-badge-fallback">{{ ach.icon }}</span>
          </span>
          <span class="milestone-meta">
            <span class="milestone-top-row">
              <strong class="milestone-name">{{ ach.name }}</strong>
              <span v-if="currentPinnedBadgeId === ach.id" class="milestone-state pinned">佩戴中 ✓</span>
              <span v-else-if="ach.unlockedAt !== null" class="milestone-state unlocked">点击佩戴</span>
              <span v-else class="milestone-state locked">{{ ach.progress }}/{{ ach.target }}</span>
            </span>
            <span class="milestone-reward">{{ ach.rewardLabel }}</span>
            <span v-if="ach.unlockedAt === null" class="milestone-bar" aria-hidden="true">
              <span :style="{ width: `${Math.min(100, Math.round((ach.progress / ach.target) * 100))}%` }" />
            </span>
          </span>
        </button>
      </div>
    </section>

    <section class="saved-album" aria-label="已收藏的纪念画">
      <div class="album-heading">
        <h3>我的相册</h3>
        <span>{{ savedCompanions.length }} / {{ companionAnimals.length }} 张纪念画</span>
      </div>
      <p v-if="!savedCompanions.length" class="album-empty">第一张纪念画，会从一起度过的时间开始。</p>
      <div class="album-grid">
        <div v-for="animal in savedCompanions" :key="animal.id" class="album-entry">
          <button
            class="picture-button"
            :aria-label="`查看${animal.name}纪念画`"
            @click="viewPicture(animal, $event)"
          >
            <CompanionScene
              class="album-thumbnail"
              :name="animal.name"
              :background-url="effectiveBackgroundUrl(animal)"
              :portrait-url="animal.portraitUrl"
              :placement="animal.placement"
              :badge-url="pinnedBadgeUrl(animal)"
              :frame-style="effectiveFrameId(animal.id)"
              mode="scene"
              :size="144"
            />
            <span aria-hidden="true">放大查看 ↗</span>
          </button>
          <div class="album-entry-copy">
            <h3>{{ companionDisplayName(animal) }}</h3>
            <p>{{ dateLabel(companionRecord(animal.id).collectedAt) }} 收藏</p>
            <span v-if="activeId === animal.id" class="album-current">正在陪伴</span>
            <button v-else class="quiet-button" @click="selectCompanion(animal.id)">换它陪伴</button>
          </div>
        </div>
      </div>
    </section>

    <dialog
      ref="viewer"
      class="picture-viewer"
      aria-labelledby="picture-title"
      @close="viewerClosed"
      @keydown.esc.stop
      @click="($event.target === viewer) && closeViewer()"
    >
      <div v-if="viewed" class="picture-sheet">
        <button class="viewer-close quiet-button" aria-label="关闭纪念画" @click="closeViewer">✕</button>
        <CompanionScene
          :name="companionDisplayName(viewed)"
          :background-url="effectiveBackgroundUrl(viewed)"
          :portrait-url="viewed.portraitUrl"
          :placement="viewed.placement"
          :effect="effectiveBackgroundItem(viewed.id).effect"
          :badge-url="pinnedBadgeUrl(viewed)"
          :frame-style="effectiveFrameId(viewed.id)"
          mode="scene"
          :size="216"
        />
        <h3 id="picture-title">{{ companionDisplayName(viewed) }}</h3>
        <p>{{ dateLabel(companionRecord(viewed.id).collectedAt) }} · 共相伴 {{ Math.floor(companionRecord(viewed.id).minutes) }} 分钟</p>
        <p v-if="effectiveFrameId(viewed.id) !== 'classic' || viewedPinnedBadgeName(viewed)" class="viewer-crest-note">
          <template v-if="effectiveFrameId(viewed.id) !== 'classic'">{{ effectiveFrameSpec(viewed.id).name }}</template>
          <template v-if="effectiveFrameId(viewed.id) !== 'classic' && viewedPinnedBadgeName(viewed)"> · </template>
          <template v-if="viewedPinnedBadgeName(viewed)">印记「{{ viewedPinnedBadgeName(viewed) }}」</template>
        </p>
      </div>
    </dialog>

    <details class="album-rules">
      <summary>纪念画与里程碑怎样联动？</summary>
      <p>
        选择一位伙伴，完成的专注时间只记给开始时的伙伴。累计 120 分钟（2 小时）后，可以收藏它的场景纪念画；中断不清零，切换也不会丢失。动物在任何阶段都始终完整陪伴，不会残缺呈现。
      </p>
      <p>
        每次达成里程碑都会自动获赠伙伴星光、解锁纪念相框（星芒/琉璃/金辉）或限定动态场景，并可将专属像素印记佩戴到任意伙伴的场景中，切换伙伴也会完整保留进度。
      </p>
    </details>

    <details class="approved-actions">
      <summary>陪伴瞬间 <span>{{ approvedCompanionActions.length }}</span></summary>
      <div class="action-grid">
        <figure v-for="action in approvedCompanionActions" :key="action.key">
          <div class="action-art">
            <img
              :src="action.url"
              :width="action.size[0] * 2"
              :height="action.size[1] * 2"
              :alt="action.title"
            />
          </div>
          <figcaption>{{ action.title }}</figcaption>
        </figure>
      </div>
    </details>

    <PixelSceneStrip
      variant="courtyard"
      :stage-level="courtyardStageLevel"
      :is-dark="resolvedColorMode === 'dark'"
      :active="true"
      :height="48"
      :caption="courtyardCaption"
      class="companion-courtyard-strip"
    />
  </div>
</template>

<style scoped>
.companion-panel {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
  color: var(--v2-ink);
}

.companion-courtyard-strip {
  flex-shrink: 0;
}

h2, h3, p, figure {
  margin: 0;
}

h2, h3 {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.5;
}

p {
  font-size: 12px;
  line-height: 1.6;
  color: var(--v2-secondary);
}

img {
  image-rendering: pixelated;
  flex-shrink: 0;
}

button {
  font: inherit;
  cursor: pointer;
  transition: background-color 160ms ease, border-color 160ms ease;
}

button:focus-visible, summary:focus-visible {
  outline: 2px solid var(--v2-accent);
  outline-offset: 2px;
}

.quiet-button {
  font-size: 12px;
  font-weight: 500;
  color: var(--v2-ink);
  padding: 5px 10px;
  border: 1px solid var(--v2-line);
  border-radius: 7px;
  background: var(--v2-surface);
  box-shadow: var(--pixel-keycap);
  flex-shrink: 0;
  transition: background-color 160ms ease, border-color 160ms ease, transform 120ms ease;
}

.quiet-button:hover {
  background: var(--ui-hover);
  border-color: color-mix(in srgb, var(--v2-accent) 34%, var(--v2-line));
}

.quiet-button:active {
  transform: translate3d(0, 1px, 0);
  box-shadow: var(--pixel-keycap-pressed);
}

.companion-heading, .companion-current {
  display: flex;
  align-items: center;
  gap: 10px;
}

.companion-heading {
  justify-content: space-between;
}

.companion-current {
  min-width: 0;
}

.companion-avatar-tile {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background-color: var(--ui-well);
  background-image: var(--pixel-dot-grid);
  border: 1px solid var(--v2-line);
  box-shadow: var(--pixel-lcd-well);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.heading-sprite {
  display: block;
  width: 36px;
  height: 36px;
  image-rendering: pixelated;
  animation: companion-idle-bob 2.6s steps(2, end) infinite;
}

.companion-title-col {
  min-width: 0;
}

.companion-current p {
  font-size: 11px;
  color: var(--v2-muted);
}

.companion-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.companion-current h2 {
  font-size: 17px;
  overflow-wrap: anywhere;
}

.rename-companion-btn {
  width: 22px;
  height: 22px;
  padding: 0;
  border-radius: 5px;
  border: 1px solid var(--v2-line);
  background: var(--v2-surface);
  box-shadow: var(--pixel-keycap);
  color: var(--v2-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.rename-companion-btn:hover {
  color: var(--v2-accent);
  border-color: color-mix(in srgb, var(--v2-accent) 34%, var(--v2-line));
}

.rename-row {
  margin-top: 2px;
}

.nickname-input {
  width: 150px;
  max-width: 100%;
  height: 26px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--v2-accent);
  background: var(--v2-surface);
  color: var(--v2-ink);
  font-size: 13px;
  font-weight: 600;
  outline: none;
}

.collection-preview {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 15px;
  border: 1px solid var(--v2-line);
  border-radius: 16px;
  background:
    radial-gradient(ellipse at 50% 15%, var(--v2-glow), transparent 65%),
    var(--v2-surface);
  box-shadow: inset 0 1px 0 var(--v2-specular), 0 6px 16px var(--v2-shadow);
}

.collection-visual {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 4px 0 2px;
}

.collection-art-frame {
  position: relative;
  padding: 10px;
  border-radius: 14px;
  border: 1px solid var(--v2-line);
  background-color: var(--ui-well);
  background-image: var(--pixel-dot-grid);
  box-shadow: var(--pixel-lcd-well);
  cursor: pointer;
  transition: border-color 180ms ease, transform 140ms steps(2, end);
}

.collection-art-frame:hover {
  border-color: color-mix(in srgb, var(--v2-accent) 38%, var(--v2-line));
}

.collection-art-frame.is-hopping .collection-art {
  animation: companion-happy-hop 320ms steps(2, end);
}

.collection-art {
  display: flex;
  justify-content: center;
}

.pet-whisper {
  position: absolute;
  top: 8px;
  left: 50%;
  transform: translateX(-50%);
  padding: 3px 9px;
  border-radius: 6px;
  background: var(--v2-popover);
  border: 1px solid color-mix(in srgb, var(--v2-accent) 42%, var(--v2-line));
  box-shadow: var(--pixel-keycap), 0 4px 10px var(--v2-shadow);
  color: var(--v2-ink);
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
  pointer-events: none;
}

.whisper-pop-enter-active,
.whisper-pop-leave-active {
  transition: opacity 180ms ease, transform 180ms steps(3, end);
}

.whisper-pop-enter-from,
.whisper-pop-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(4px);
}

@keyframes companion-idle-bob {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-1px); }
}

@keyframes companion-happy-hop {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-4px); }
}

@media (prefers-reduced-motion: reduce) {
  .heading-sprite,
  .collection-art-frame.is-hopping .collection-art {
    animation: none;
  }
}

.visual-tools {
  display: flex;
  align-items: center;
  gap: 8px;
}

.frame-strip {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  width: 100%;
  padding-top: 2px;
}

.frame-strip-label {
  font-size: 10.5px;
  font-weight: 600;
  color: var(--v2-muted);
  flex-shrink: 0;
}

.frame-pills {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px;
  border-radius: 8px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
}

.frame-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2.5px 8px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--v2-secondary);
  font-size: 10.5px;
  font-weight: 500;
  line-height: 1.35;
}

.frame-pill:hover {
  color: var(--v2-ink);
  background: var(--ui-hover);
}

.frame-pill.active {
  background: var(--v2-accent-soft);
  border-color: color-mix(in srgb, var(--v2-accent) 34%, transparent);
  color: var(--v2-accent);
  font-weight: 650;
}

.frame-pill.locked {
  opacity: 0.56;
}

.frame-lock-dot {
  width: 4px;
  height: 4px;
  border-radius: 1px;
  background: currentColor;
  opacity: 0.72;
}

/* ===== 伙伴里程碑印记闭环区 ===== */
.milestone-vault {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 13px;
  border-radius: 15px;
  border: 1px solid var(--v2-line);
  background: var(--v2-surface);
  box-shadow: inset 0 1px 0 var(--v2-specular), 0 4px 12px var(--v2-shadow);
}

.milestone-heading {
  margin-bottom: 0;
  align-items: center;
}

.milestone-title-group {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.milestone-count {
  font-size: 11px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  color: var(--v2-muted);
}

.milestone-starlight-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  color: var(--v2-accent);
  background: var(--v2-accent-soft);
  border: 1px solid color-mix(in srgb, var(--v2-accent) 26%, transparent);
}

.milestone-sub {
  font-size: 11px;
  line-height: 1.5;
  color: var(--v2-muted);
}

.milestone-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}

.milestone-card {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 8px;
  border-radius: 10px;
  border: 1px solid var(--v2-line-soft);
  background: var(--ui-well);
  color: var(--v2-ink);
  text-align: left;
  min-width: 0;
  transition: border-color 140ms ease, background-color 140ms ease, transform 120ms ease;
}

.milestone-card:hover {
  border-color: color-mix(in srgb, var(--v2-accent) 32%, var(--v2-line));
  background: var(--ui-hover);
}

.milestone-card:active {
  transform: translate3d(0, 1px, 0);
}

.milestone-card.unlocked {
  background: var(--v2-surface);
  border-color: color-mix(in srgb, var(--v2-accent) 24%, var(--v2-line));
}

.milestone-card.pinned {
  border-color: var(--v2-accent);
  background: color-mix(in srgb, var(--v2-accent) 11%, var(--v2-surface));
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--v2-accent) 22%, transparent);
}

.milestone-sprite-well {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  background-color: var(--v2-surface);
  background-image: var(--pixel-dot-grid);
  border: 1px solid var(--v2-line-soft);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.milestone-badge-img {
  display: block;
  width: 30px;
  height: 30px;
  image-rendering: pixelated;
  filter: grayscale(0.88) opacity(0.45);
  transition: filter 180ms ease;
}

.milestone-card.unlocked .milestone-badge-img {
  filter: none;
}

.milestone-badge-fallback {
  font-size: 13px;
  color: var(--v2-muted);
}

.milestone-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.milestone-top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}

.milestone-name {
  font-size: 11.5px;
  font-weight: 650;
  color: var(--v2-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.milestone-card:not(.unlocked) .milestone-name {
  color: var(--v2-secondary);
}

.milestone-state {
  font-size: 9.5px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.milestone-state.locked {
  color: var(--v2-muted);
}

.milestone-state.unlocked {
  color: var(--v2-accent);
}

.milestone-state.pinned {
  color: var(--v2-accent);
  padding: 0 4px;
  border-radius: 4px;
  background: var(--v2-accent-soft);
}

.milestone-reward {
  font-size: 9.5px;
  line-height: 1.35;
  color: var(--v2-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.milestone-bar {
  display: block;
  width: 100%;
  height: 3px;
  margin-top: 2px;
  border-radius: 2px;
  background: color-mix(in srgb, var(--v2-line) 70%, transparent);
  overflow: hidden;
}

.milestone-bar > span {
  display: block;
  height: 100%;
  background: var(--v2-accent);
  opacity: 0.78;
}

.viewer-crest-note {
  font-size: 11px;
  font-weight: 600;
  color: var(--v2-accent);
}

.collection-copy {
  width: 100%;
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 6px 12px;
  align-items: center;
}

.collection-copy h3 {
  font-size: 12px;
  font-weight: 500;
  color: var(--v2-secondary);
}

.companion-time {
  grid-column: 2;
  grid-row: 1 / 3;
  margin: 0;
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  font-variant-numeric: tabular-nums;
}

.companion-pixel-mins {
  color: var(--v2-accent);
}

.companion-time-unit {
  font-size: 11px;
  color: var(--v2-muted);
}

.collection-status {
  margin: 0;
  font-size: 12px;
}

.stage-meter {
  grid-column: 1 / -1;
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-top: 2px;
}

.stage-bar {
  height: 6px;
  padding: 1px;
  border-radius: 2px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line);
  overflow: hidden;
}

.stage-bar span {
  display: block;
  height: 100%;
  background: repeating-linear-gradient(
    90deg,
    var(--v2-accent) 0 6px,
    transparent 6px 8px
  );
  transition: width 260ms cubic-bezier(0.22, 1, 0.36, 1);
}

.stage-caption {
  font-size: 11px;
  color: var(--v2-muted);
}

.collection-rule {
  grid-column: 1 / -1;
  font-size: 11px;
  color: var(--v2-muted);
}

.text-button {
  font-size: 11.5px;
  font-weight: 500;
  padding: 4px 10px;
  border: 1px solid var(--v2-line);
  border-radius: 6px;
  color: var(--v2-accent);
  background: var(--v2-surface);
  box-shadow: var(--pixel-keycap);
}

.text-button:hover {
  background: var(--ui-hover);
  border-color: color-mix(in srgb, var(--v2-accent) 36%, var(--v2-line));
}

.text-button:active {
  transform: translate3d(0, 1px, 0);
  box-shadow: var(--pixel-keycap-pressed);
}

.collect-button {
  grid-column: 1 / -1;
  justify-self: start;
  font-size: 12px;
  font-weight: 600;
  margin-top: 4px;
  padding: 7px 14px;
  border: 1px solid color-mix(in srgb, #000 18%, var(--v2-accent));
  border-radius: 7px;
  background-color: var(--v2-accent);
  background-image: var(--pixel-dither);
  box-shadow: var(--pixel-bevel-sm);
  color: var(--v2-on-accent);
}

.collect-button:hover {
  filter: brightness(1.06);
}

.collect-button:active {
  transform: translate3d(0, 1px, 0);
  box-shadow: var(--pixel-bevel-pressed);
}

.collected-label {
  grid-column: 1 / -1;
  font-size: 12px;
  font-weight: 600;
  color: var(--v2-accent);
}

.album-heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.album-heading h3 {
  font-size: 14px;
}

.album-heading span, .album-current {
  font-size: 12px;
  color: var(--v2-secondary);
}

.album-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.album-entry {
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: stretch;
  min-width: 0;
}

.album-entry-copy {
  text-align: center;
  min-width: 0;
}

.album-entry-copy h3 {
  font-size: 13px;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.album-entry-copy p {
  font-size: 11px;
  margin-top: 2px;
}

.album-entry-copy .quiet-button,
.album-current {
  display: inline-block;
  margin-top: 8px;
}

.album-empty {
  padding: 12px 0;
}

.picture-button {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  padding: 8px 0;
  background: var(--v2-surface);
  border: 1px solid var(--v2-line);
  border-radius: 12px;
  cursor: zoom-in;
  transition: transform 160ms ease, background-color 160ms ease;
}

.picture-button:hover {
  transform: translateY(-2px);
  background: color-mix(in srgb, var(--v2-glow) 60%, var(--v2-surface));
}

.picture-button span {
  position: absolute;
  bottom: 8px;
  left: 50%;
  transform: translateX(-50%);
  white-space: nowrap;
  padding: 3px 6px;
  background: var(--v2-popover);
  color: var(--v2-ink);
  font-size: 10px;
  border-radius: 4px;
  opacity: 0;
  transition: opacity 160ms ease;
}

.picture-button:hover span,
.picture-button:focus-visible span {
  opacity: 1;
}

.picture-viewer,
.companion-chooser {
  position: fixed;
  inset: 0;
  margin: auto;
  padding: 0;
  border: 1px solid var(--v2-line);
  border-radius: 16px;
  background: var(--v2-popover);
  color: var(--v2-ink);
  max-width: calc(100% - 24px);
  max-height: calc(100% - 24px);
  overflow: auto;
  box-shadow: 0 16px 40px var(--v2-shadow);
}

.picture-viewer::backdrop,
.companion-chooser::backdrop {
  border-radius: 22px;
  background: color-mix(in srgb, #000 24%, transparent);
}

.picture-sheet {
  position: relative;
  display: flex;
  align-items: center;
  flex-direction: column;
  gap: 8px;
  padding: 40px 18px 18px;
}

.viewer-close {
  position: absolute;
  right: 10px;
  top: 10px;
}

.companion-chooser {
  width: min(384px, calc(100% - 24px));
  height: min(520px, calc(100% - 24px));
  box-sizing: border-box;
  overflow: hidden;
}

.companion-chooser[open] {
  display: flex;
  flex-direction: column;
}

.chooser-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 16px 0;
  flex-shrink: 0;
}

.chooser-header h3 {
  font-size: 14px;
}

.choice-note {
  padding: 4px 16px 8px;
  flex-shrink: 0;
}

.family-filters {
  position: relative;
  display: grid;
  grid-template-columns: repeat(var(--seg-count, 5), minmax(0, 1fr));
  align-items: center;
  margin: 0 12px 10px;
  padding: 3px;
  border-radius: 9px;
  background-color: var(--ui-well);
  background-image: var(--pixel-dot-grid);
  border: 1px solid var(--v2-line);
  box-shadow: var(--pixel-lcd-well);
  flex-shrink: 0;
}

.filter-pixel-thumb {
  position: absolute;
  top: 3px;
  bottom: 3px;
  left: 3px;
  width: calc((100% - 6px) / var(--seg-count, 5));
  border-radius: 6px;
  background-color: var(--v2-accent);
  background-image: var(--pixel-dither);
  border: 1px solid color-mix(in srgb, #000 18%, var(--v2-accent));
  box-shadow: var(--pixel-bevel-sm);
  transform: translate3d(calc(var(--seg-index, 0) * 100%), 0, 0);
  transition: transform 220ms cubic-bezier(0.22, 1.06, 0.36, 1);
  pointer-events: none;
  z-index: 0;
}

.family-filters button {
  position: relative;
  z-index: 1;
  font-size: 11px;
  font-weight: 500;
  padding: 5px 2px;
  border-radius: 6px;
  background: transparent;
  color: var(--v2-secondary);
  border: 0;
  white-space: nowrap;
  text-align: center;
  transition: color 130ms steps(3, end);
}

.family-filters button:hover {
  color: var(--v2-ink);
}

.family-filters button[aria-pressed='true'] {
  color: var(--v2-on-accent);
  font-weight: 650;
}

.chooser-content {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  scrollbar-gutter: stable;
  padding: 4px 12px 12px;
  overscroll-behavior: contain;
}

.companion-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.companion-option {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 8px 4px;
  border: 1px solid var(--v2-line);
  border-radius: 10px;
  background: var(--v2-surface);
  color: var(--v2-ink);
  font-size: 11px;
  text-align: center;
}

.companion-option:hover {
  background: var(--ui-hover);
}

.companion-option[aria-pressed='true'] {
  border-color: var(--v2-accent);
  background: color-mix(in srgb, var(--v2-accent) 12%, transparent);
}

.option-name {
  line-height: 1.4;
  min-height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow-wrap: anywhere;
}

.option-mins {
  font-size: 10px;
  color: var(--v2-muted);
}

.companion-check {
  position: absolute;
  right: 4px;
  top: 4px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  font-size: 10px;
  line-height: 16px;
  color: var(--v2-on-accent);
}

.companion-option[aria-pressed='true'] .companion-check {
  background: var(--v2-accent);
}

.legacy-hint {
  grid-column: 1 / -1;
  text-align: center;
  padding: 16px 0;
}

.legacy-card {
  cursor: default;
}

.chooser-note {
  padding: 8px 16px 12px;
  border-top: 1px solid var(--v2-line);
  flex-shrink: 0;
  font-size: 11px;
}

.bg-header-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.focus-points-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--v2-accent);
  background: color-mix(in srgb, var(--v2-accent) 13%, transparent);
  border: 1px solid color-mix(in srgb, var(--v2-accent) 26%, transparent);
}

.bg-thumb-wrap {
  position: relative;
  width: 72px;
  height: 72px;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid var(--v2-line);
}

.bg-thumb-img {
  display: block;
  width: 72px;
  height: 72px;
  image-rendering: pixelated;
}

.bg-option.is-locked .bg-thumb-img {
  filter: saturate(0.75) brightness(0.92);
}

.bg-option.can-afford:hover .bg-thumb-img {
  filter: none;
}

.bg-tag {
  position: absolute;
  left: 3px;
  bottom: 3px;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.35;
  backdrop-filter: blur(4px);
}

.bg-tag.default,
.bg-tag.owned {
  background: color-mix(in srgb, var(--v2-popover) 88%, transparent);
  color: var(--v2-ink);
  border: 1px solid var(--v2-line);
}

.bg-tag.cost {
  background: color-mix(in srgb, #1c1917 78%, transparent);
  color: #fde68a;
  border: 1px solid color-mix(in srgb, #fde68a 35%, transparent);
}

.bg-tag.milestone {
  background: color-mix(in srgb, var(--v2-accent) 88%, #1c1917);
  color: var(--v2-on-accent);
  border: 1px solid color-mix(in srgb, var(--v2-accent) 45%, transparent);
}

.bg-option-name {
  min-height: 20px;
}

.bg-chooser-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.bg-footer-msg {
  color: var(--v2-secondary);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bg-reset-btn {
  padding: 3px 8px;
  font-size: 11px;
}

.album-rules summary {
  font-size: 12px;
  line-height: 1.6;
  color: var(--v2-secondary);
  cursor: pointer;
}

.album-rules summary:hover {
  color: var(--v2-ink);
}

.album-rules p {
  margin-top: 8px;
}

.approved-actions {
  border-block: 1px solid var(--v2-line);
  padding: 8px 0;
}

.approved-actions summary {
  font-size: 12px;
  cursor: pointer;
  line-height: 2;
}

.approved-actions summary span {
  font-size: 11px;
  color: var(--v2-muted);
  margin-left: 6px;
}

.action-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding: 8px 0;
}

.action-grid figure {
  text-align: center;
  min-width: 0;
}

.action-art {
  height: 72px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.action-art img {
  max-width: 100%;
  object-fit: contain;
}

.action-grid figcaption {
  font-size: 11px;
  color: var(--v2-secondary);
  line-height: 1.5;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 359px) {
  .companion-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .album-grid,
  .milestone-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  button,
  .picture-button,
  .picture-button span,
  .stage-bar span {
    transition: none;
  }
}
</style>
