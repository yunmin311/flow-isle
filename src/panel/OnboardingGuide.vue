<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useSettings, type ColorMode, type IslandDisplayMode, type UnreadBadgeMode } from '../composables/useSettings'
import { useCompanion } from '../composables/useCompanion'
import { triggerPixelBurstFromEvent } from '../utils/pixelSpark'

const emit = defineEmits<{
  complete: []
}>()

const { settings } = useSettings()
const { animals, selectedCompanion, selectedId, selectCompanion, companionDisplayName } = useCompanion()

const TOTAL_STEPS = 5
const step = ref(0)
const slideDir = ref<'next' | 'prev'>('next')

const starterCompanions = computed(() => {
  const wanted = [selectedId.value, 'cat-calico', 'dog-shiba', 'fox-red']
  const seen = new Set<string>()
  const picked = []
  for (const id of wanted) {
    if (seen.has(id)) continue
    const found = animals.find(a => a.id === id)
    if (found) {
      seen.add(id)
      picked.push(found)
    }
    if (picked.length >= 3) break
  }
  return picked
})

const activeCompanionName = computed(() => companionDisplayName(selectedCompanion.value))

const formattedShortcut = computed(() => {
  const raw = (settings.value.shortcutKey ?? '').trim()
  if (!raw) return '未启用（可点岛打开）'
  return raw.replace(/Control/g, 'Ctrl')
})

const shortcutParts = computed(() => {
  const raw = (settings.value.shortcutKey ?? '').trim()
  if (!raw) return ['点击灵动岛']
  return raw.replace(/Control/g, 'Ctrl').split('+').filter(Boolean)
})

const stepMeta = computed(() => {
  const name = activeCompanionName.value
  const list = [
    {
      kicker: 'STEP 1 · 认识小岛',
      title: '挑一位陪你专注的像素伙伴',
      whisper: `你好呀！我是「${name}」，用 20 秒带你认识 FlowIsle。`,
    },
    {
      kicker: 'STEP 2 · 顶部的三种手势',
      title: '一个灵动岛，三种顺手用法',
      whisper: '平时安静待在屏幕顶部，需要时一秒呼出不打扰。',
    },
    {
      kicker: 'STEP 3 · 顺手定制',
      title: '现在就能实时调出你的风格',
      whisper: '所有选项立刻生效，不喜欢红点焦虑就保持关闭吧！',
    },
    {
      kicker: 'STEP 4 · 随身工具箱',
      title: '专注、电台与零拷贝文件暂存',
      whisper: '专注越久我会越开心，还能一起解锁相册与场景哦。',
    },
    {
      kicker: 'STEP 5 · 准备就绪',
      title: '一切就位，开启专注心流',
      whisper: '我会一直守在屏幕顶部陪你，随时右键找我聊聊！',
    },
  ]
  return list[step.value] ?? list[0]
})

function goStep(target: number) {
  const next = Math.max(0, Math.min(TOTAL_STEPS - 1, target))
  if (next === step.value) return
  slideDir.value = next > step.value ? 'next' : 'prev'
  step.value = next
}

function nextStep(ev?: MouseEvent) {
  if (step.value >= TOTAL_STEPS - 1) {
    if (ev) triggerPixelBurstFromEvent(ev, 'accent', 12)
    finish()
    return
  }
  goStep(step.value + 1)
}

function prevStep() {
  if (step.value > 0) goStep(step.value - 1)
}

function pickCompanion(id: string, ev: MouseEvent) {
  selectCompanion(id)
  triggerPixelBurstFromEvent(ev, 'accent', 7)
}

function setDisplayMode(mode: IslandDisplayMode) {
  settings.value.islandDisplayMode = mode
}

function setColorMode(mode: ColorMode) {
  settings.value.colorMode = mode
}

function setUnreadMode(mode: UnreadBadgeMode) {
  settings.value.unreadBadgeMode = mode
}

function finish() {
  settings.value.onboardingCompleted = true
  emit('complete')
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    finish()
  } else if (event.key === 'ArrowRight' || event.key === 'Enter') {
    if (document.activeElement?.tagName === 'BUTTON') return
    event.preventDefault()
    nextStep()
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    prevStep()
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown, true)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown, true)
})
</script>

<template>
  <div class="onboarding-backdrop" role="dialog" aria-modal="true" aria-label="FlowIsle 像素伙伴新手指引">
    <div class="onboarding-sheet">
      <!-- 顶部进度条与跳过 -->
      <header class="ob-head">
        <div class="ob-dots" role="tablist" aria-label="指引步骤">
          <button
            v-for="idx in TOTAL_STEPS"
            :key="idx"
            type="button"
            class="ob-dot"
            :class="{ active: step === idx - 1, done: step > idx - 1 }"
            :aria-label="`第 ${idx} 步`"
            @click="goStep(idx - 1)"
          />
        </div>
        <button type="button" class="ob-skip" @click="finish">跳过指引</button>
      </header>

      <!-- 像素伙伴导览舞台 -->
      <section class="ob-stage">
        <div
          class="ob-stage-bg"
          :style="{ backgroundImage: `url(${selectedCompanion.backgroundUrl})` }"
          aria-hidden="true"
        />
        <div class="ob-stage-inner">
          <div class="ob-pet-frame">
            <img
              :src="selectedCompanion.sitUrl"
              :alt="activeCompanionName"
              class="ob-pet-sprite"
              draggable="false"
            />
            <span class="ob-pet-spark" aria-hidden="true">✦</span>
          </div>
          <div class="ob-speech">
            <span class="ob-kicker">{{ stepMeta.kicker }}</span>
            <p class="ob-whisper">{{ stepMeta.whisper }}</p>
          </div>
        </div>
      </section>

      <!-- 步骤内容体 -->
      <div class="ob-body">
        <Transition :name="slideDir === 'next' ? 'ob-slide-next' : 'ob-slide-prev'" mode="out-in">
          <!-- Step 1: 选择像素伙伴 -->
          <div v-if="step === 0" key="s0" class="ob-step">
            <h2 class="ob-title">{{ stepMeta.title }}</h2>
            <p class="ob-desc">每次番茄专注都会为你和伙伴累积亲密时长，之后随时可在伙伴图鉴里自由切换 20+ 只小动物。</p>
            <div class="pet-picker-grid">
              <button
                v-for="pet in starterCompanions"
                :key="pet.id"
                type="button"
                class="pet-option"
                :class="{ active: selectedId === pet.id }"
                @click="pickCompanion(pet.id, $event)"
              >
                <div class="pet-option-art">
                  <img :src="pet.sitUrl" :alt="pet.name" class="pet-option-img" draggable="false" />
                </div>
                <span class="pet-option-name">{{ companionDisplayName(pet) }}</span>
                <span v-if="selectedId === pet.id" class="pet-option-badge">已同行</span>
              </button>
            </div>
          </div>

          <!-- Step 2: 灵动岛三种手势与快捷键 -->
          <div v-else-if="step === 1" key="s1" class="ob-step">
            <h2 class="ob-title">{{ stepMeta.title }}</h2>
            <div class="gesture-list">
              <div class="gesture-card">
                <span class="gesture-tag accent">左键 / 快捷键</span>
                <div class="gesture-copy">
                  <strong>打开或收起完整面板</strong>
                  <div class="kbd-row">
                    <span>点击灵动岛，或随时按下</span>
                    <span class="kbd-group">
                      <kbd v-for="k in shortcutParts" :key="k" class="ob-kbd">{{ k }}</kbd>
                    </span>
                  </div>
                </div>
              </div>

              <div class="gesture-card">
                <span class="gesture-tag">右键点岛</span>
                <div class="gesture-copy">
                  <strong>唤出双栏快捷指挥卡</strong>
                  <span>不切大面板，直接启停专注待办、复制剪贴板/文件、切电台与调音量；点桌面外部即收起。</span>
                </div>
              </div>

              <div class="gesture-card">
                <span class="gesture-tag break">拖入文件</span>
                <div class="gesture-copy">
                  <strong>四段磁吸文件口袋</strong>
                  <span>把文件拖向屏幕顶部灵动岛自动暂存（零拷贝），点一下就能 Ctrl+V 发给微信或浏览器。</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Step 3: 实时偏好微调 -->
          <div v-else-if="step === 2" key="s2" class="ob-step">
            <h2 class="ob-title">{{ stepMeta.title }}</h2>
            <div class="pref-list">
              <div class="pref-row">
                <div class="pref-info">
                  <strong>灵动岛形态</strong>
                  <span>停靠模式悬停滑出，常驻模式全天可见</span>
                </div>
                <div class="ob-seg">
                  <button
                    type="button"
                    class="ob-seg-btn"
                    :class="{ active: settings.islandDisplayMode === 'dock' }"
                    @click="setDisplayMode('dock')"
                  >
                    停靠
                  </button>
                  <button
                    type="button"
                    class="ob-seg-btn"
                    :class="{ active: settings.islandDisplayMode === 'resident' }"
                    @click="setDisplayMode('resident')"
                  >
                    常驻
                  </button>
                </div>
              </div>

              <div class="pref-row">
                <div class="pref-info">
                  <strong>外观明暗</strong>
                  <span>支持 7 套矿石玻璃浅/深主题</span>
                </div>
                <div class="ob-seg">
                  <button
                    type="button"
                    class="ob-seg-btn"
                    :class="{ active: settings.colorMode === 'system' }"
                    @click="setColorMode('system')"
                  >
                    自动
                  </button>
                  <button
                    type="button"
                    class="ob-seg-btn"
                    :class="{ active: settings.colorMode === 'light' }"
                    @click="setColorMode('light')"
                  >
                    浅色
                  </button>
                  <button
                    type="button"
                    class="ob-seg-btn"
                    :class="{ active: settings.colorMode === 'dark' }"
                    @click="setColorMode('dark')"
                  >
                    深色
                  </button>
                </div>
              </div>

              <div class="pref-row">
                <div class="pref-info">
                  <strong>未读红点提示</strong>
                  <span>默认关闭，拒绝未读数字焦虑</span>
                </div>
                <div class="ob-seg">
                  <button
                    type="button"
                    class="ob-seg-btn"
                    :class="{ active: (settings.unreadBadgeMode ?? 'off') === 'off' }"
                    @click="setUnreadMode('off')"
                  >
                    关闭
                  </button>
                  <button
                    type="button"
                    class="ob-seg-btn"
                    :class="{ active: settings.unreadBadgeMode === 'dot' }"
                    @click="setUnreadMode('dot')"
                  >
                    微点
                  </button>
                  <button
                    type="button"
                    class="ob-seg-btn"
                    :class="{ active: settings.unreadBadgeMode === 'count' }"
                    @click="setUnreadMode('count')"
                  >
                    数字
                  </button>
                </div>
              </div>

              <label class="pref-row clickable">
                <div class="pref-info">
                  <strong>全屏游戏 / 视频自动避让</strong>
                  <span>自动隐匿灵动岛并释放全局快捷键</span>
                </div>
                <input
                  v-model="settings.hideInFullscreen"
                  type="checkbox"
                  class="ob-switch"
                />
              </label>
            </div>
          </div>

          <!-- Step 4: 核心亮点一览 -->
          <div v-else-if="step === 3" key="s3" class="ob-step">
            <h2 class="ob-title">{{ stepMeta.title }}</h2>
            <div class="feature-list">
              <div class="feature-item">
                <span class="feature-icon" aria-hidden="true">✦</span>
                <div>
                  <strong>专注 × 伙伴纪念相册</strong>
                  <p>每专注一轮都会累积星光，解锁里程碑成就徽章、纪念相框与 15+ 手绘场景。</p>
                </div>
              </div>
              <div class="feature-item">
                <span class="feature-icon" aria-hidden="true">♪</span>
                <div>
                  <strong>专注电台 × 剪贴板暂存</strong>
                  <p>内置 24h 编程 / Lo-Fi / 声景电台，并自动整理近期文本、截图与暂存文件。</p>
                </div>
              </div>
              <div class="feature-item">
                <span class="feature-icon" aria-hidden="true">⌘</span>
                <div>
                  <strong>按需裁剪，保持轻盈</strong>
                  <p>可在「设置 → 通用 → 功能模块」自由隐藏用不到的标签页，面板尺寸也能随心微调。</p>
                </div>
              </div>
            </div>
          </div>

          <!-- Step 5: 启程 -->
          <div v-else key="s4" class="ob-step ready-step">
            <h2 class="ob-title">{{ stepMeta.title }}</h2>
            <p class="ob-desc">记住这三个小口诀，用起来会非常顺手：</p>
            <div class="recap-grid">
              <div class="recap-pill">
                <span class="recap-label">开大面板</span>
                <strong>{{ formattedShortcut }}</strong>
              </div>
              <div class="recap-pill">
                <span class="recap-label">快捷指挥卡</span>
                <strong>右键灵动岛</strong>
              </div>
              <div class="recap-pill">
                <span class="recap-label">文件暂存</span>
                <strong>直接拖到岛上</strong>
              </div>
            </div>
            <p class="ob-replay-hint">之后随时可以在「设置 → 通用 → 新手指引」里重新回顾。</p>
          </div>
        </Transition>
      </div>

      <!-- 底部导航按钮 -->
      <footer class="ob-foot">
        <button
          v-if="step > 0"
          type="button"
          class="ob-btn secondary"
          @click="prevStep"
        >
          上一步
        </button>
        <span v-else class="ob-counter">{{ step + 1 }} / {{ TOTAL_STEPS }}</span>

        <button
          type="button"
          class="ob-btn primary"
          @click="nextStep($event)"
        >
          {{ step === TOTAL_STEPS - 1 ? '开启 FlowIsle ✦' : '下一步 ›' }}
        </button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.onboarding-backdrop {
  position: absolute;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  background: color-mix(in srgb, var(--v2-shell) 88%, transparent);
  border-radius: inherit;
  box-sizing: border-box;
  font-family: var(--font-ui);
  color: var(--v2-ink);
}

.onboarding-sheet {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  max-height: 556px;
  border-radius: 18px;
  background: var(--v2-surface);
  border: 1px solid var(--v2-line);
  box-shadow:
    0 14px 36px var(--v2-shadow),
    inset 0 1px 0 var(--v2-specular);
  overflow: hidden;
  box-sizing: border-box;
}

.ob-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 11px 14px 8px;
  flex-shrink: 0;
}

.ob-dots {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.ob-dot {
  width: 7px;
  height: 7px;
  padding: 0;
  border-radius: 999px;
  border: 0;
  background: var(--v2-line);
  cursor: pointer;
  transition: width 200ms cubic-bezier(0.22, 1, 0.36, 1), background-color 150ms ease;
}

.ob-dot.done {
  background: color-mix(in srgb, var(--v2-accent) 46%, transparent);
}

.ob-dot.active {
  width: 22px;
  background: var(--v2-accent);
}

.ob-skip {
  padding: 3px 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--v2-secondary);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 550;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.ob-skip:hover {
  background: var(--ui-well);
  color: var(--v2-ink);
}

/* 伙伴导览舞台 */
.ob-stage {
  position: relative;
  margin: 0 14px;
  border-radius: 14px;
  border: 1px solid var(--v2-line-soft);
  background: var(--ui-well);
  overflow: hidden;
  flex-shrink: 0;
}

.ob-stage-bg {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  opacity: 0.22;
  pointer-events: none;
}

.ob-stage-inner {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 10px 12px;
}

.ob-pet-frame {
  position: relative;
  width: 52px;
  height: 52px;
  border-radius: 13px;
  background: var(--v2-surface);
  border: 1px solid color-mix(in srgb, var(--v2-accent) 30%, var(--v2-line));
  box-shadow: 0 3px 10px var(--v2-shadow);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.ob-pet-sprite {
  width: 44px;
  height: 44px;
  object-fit: contain;
  image-rendering: pixelated;
  animation: ob-pet-hop 1.3s ease-in-out infinite alternate;
}

@keyframes ob-pet-hop {
  from {
    transform: translate3d(0, 1px, 0);
  }
  to {
    transform: translate3d(0, -2.5px, 0);
  }
}

.ob-pet-spark {
  position: absolute;
  top: -4px;
  right: -3px;
  font-size: 11px;
  color: var(--v2-accent);
  line-height: 1;
}

.ob-speech {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.ob-kicker {
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: var(--v2-accent);
}

.ob-whisper {
  margin: 0;
  font-size: 12px;
  font-weight: 550;
  line-height: 1.45;
  color: var(--v2-ink);
}

/* 步骤正文 */
.ob-body {
  position: relative;
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 14px 8px;
}

.ob-step {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ob-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--v2-ink);
  letter-spacing: -0.01em;
}

.ob-desc {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--v2-secondary);
}

/* Step 1: 伙伴三选一 */
.pet-picker-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-top: 2px;
}

.pet-option {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 10px 6px 9px;
  border-radius: 13px;
  border: 1px solid var(--v2-line);
  background: var(--ui-well);
  color: var(--v2-ink);
  font-family: inherit;
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease, transform 120ms ease;
}

.pet-option:hover {
  background: var(--ui-hover);
  border-color: color-mix(in srgb, var(--v2-accent) 36%, var(--v2-line));
}

.pet-option:active {
  transform: scale(0.97);
}

.pet-option.active {
  background: var(--v2-accent-soft);
  border-color: var(--v2-accent);
}

.pet-option-art {
  width: 56px;
  height: 56px;
  border-radius: 11px;
  background: var(--v2-surface);
  display: flex;
  align-items: center;
  justify-content: center;
}

.pet-option-img {
  width: 48px;
  height: 48px;
  object-fit: contain;
  image-rendering: pixelated;
}

.pet-option-name {
  font-size: 11.5px;
  font-weight: 600;
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}

.pet-option-badge {
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--v2-accent);
  color: var(--v2-on-accent);
  font-size: 9.5px;
  font-weight: 650;
}

/* Step 2: 三大手势 */
.gesture-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.gesture-card {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 9px 10px;
  border-radius: 11px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
}

.gesture-tag {
  padding: 2px 7px;
  border-radius: 6px;
  background: var(--v2-surface);
  border: 1px solid var(--v2-line);
  color: var(--v2-secondary);
  font-size: 10.5px;
  font-weight: 650;
  white-space: nowrap;
  flex-shrink: 0;
}

.gesture-tag.accent {
  background: var(--v2-accent-soft);
  border-color: color-mix(in srgb, var(--v2-accent) 34%, transparent);
  color: var(--v2-accent);
}

.gesture-tag.break {
  background: color-mix(in srgb, var(--v2-break) 15%, transparent);
  border-color: color-mix(in srgb, var(--v2-break) 34%, transparent);
  color: var(--v2-break);
}

.gesture-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.gesture-copy strong {
  font-size: 12px;
  font-weight: 650;
  color: var(--v2-ink);
}

.gesture-copy span,
.kbd-row {
  font-size: 11px;
  line-height: 1.45;
  color: var(--v2-secondary);
}

.kbd-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
}

.kbd-group {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.ob-kbd {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--v2-surface);
  border: 1px solid var(--v2-line);
  box-shadow: 0 1px 0 var(--v2-line);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 650;
  color: var(--v2-ink);
}

/* Step 3: 实时偏好 */
.pref-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pref-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 11px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
}

.pref-row.clickable {
  cursor: pointer;
}

.pref-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.pref-info strong {
  font-size: 12px;
  font-weight: 600;
  color: var(--v2-ink);
}

.pref-info span {
  font-size: 10.5px;
  color: var(--v2-secondary);
}

.ob-seg {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: var(--v2-surface);
  border: 1px solid var(--v2-line);
  flex-shrink: 0;
}

.ob-seg-btn {
  height: 23px;
  padding: 0 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--v2-secondary);
  font-family: inherit;
  font-size: 11px;
  font-weight: 550;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.ob-seg-btn:hover {
  color: var(--v2-ink);
}

.ob-seg-btn.active {
  background: var(--v2-accent);
  color: var(--v2-on-accent);
  font-weight: 650;
}

.ob-switch {
  appearance: none;
  -webkit-appearance: none;
  position: relative;
  width: 34px;
  height: 19px;
  margin: 0;
  border-radius: 6px;
  border: 1px solid var(--v2-line);
  background: var(--v2-surface);
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 150ms ease, border-color 150ms ease;
}

.ob-switch::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 13px;
  height: 13px;
  border-radius: 3.5px;
  background: var(--v2-secondary);
  transition: transform 180ms cubic-bezier(0.22, 1.08, 0.36, 1), background-color 150ms ease;
}

.ob-switch:checked {
  background: var(--v2-accent);
  border-color: transparent;
}

.ob-switch:checked::after {
  transform: translate3d(15px, 0, 0);
  background: var(--v2-on-accent);
}

/* Step 4: 核心亮点 */
.feature-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.feature-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 10px;
  border-radius: 11px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line-soft);
}

.feature-icon {
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: var(--v2-accent-soft);
  color: var(--v2-accent);
  font-size: 13px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.feature-item strong {
  display: block;
  font-size: 12px;
  font-weight: 650;
  color: var(--v2-ink);
  margin-bottom: 2px;
}

.feature-item p {
  margin: 0;
  font-size: 11px;
  line-height: 1.45;
  color: var(--v2-secondary);
}

/* Step 5: 总结 */
.recap-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 7px;
  margin-top: 2px;
}

.recap-pill {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 11px 6px;
  border-radius: 12px;
  background: var(--ui-well);
  border: 1px solid var(--v2-line);
  text-align: center;
}

.recap-label {
  font-size: 10px;
  color: var(--v2-secondary);
}

.recap-pill strong {
  font-size: 11.5px;
  font-weight: 650;
  color: var(--v2-accent);
  word-break: break-word;
}

.ob-replay-hint {
  margin: 4px 0 0;
  font-size: 11px;
  color: var(--v2-muted);
  text-align: center;
}

/* 底部按钮栏 */
.ob-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px 12px;
  border-top: 1px solid var(--v2-line-soft);
  flex-shrink: 0;
}

.ob-counter {
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  color: var(--v2-secondary);
  font-variant-numeric: tabular-nums;
}

.ob-btn {
  height: 32px;
  padding: 0 15px;
  border-radius: 9px;
  border: 1px solid var(--v2-line);
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease, transform 90ms ease;
}

.ob-btn:active {
  transform: scale(0.97);
}

.ob-btn.secondary {
  background: var(--ui-well);
  color: var(--v2-ink);
}

.ob-btn.secondary:hover {
  background: var(--ui-hover);
}

.ob-btn.primary {
  background: var(--v2-accent);
  border-color: transparent;
  color: var(--v2-on-accent);
}

.ob-btn.primary:hover {
  filter: brightness(1.06);
}

/* 步骤切换过渡 */
.ob-slide-next-enter-active,
.ob-slide-next-leave-active,
.ob-slide-prev-enter-active,
.ob-slide-prev-leave-active {
  transition: opacity 160ms ease, transform 190ms cubic-bezier(0.22, 1, 0.36, 1);
}

.ob-slide-next-enter-from {
  opacity: 0;
  transform: translate3d(14px, 0, 0);
}

.ob-slide-next-leave-to {
  opacity: 0;
  transform: translate3d(-10px, 0, 0);
}

.ob-slide-prev-enter-from {
  opacity: 0;
  transform: translate3d(-14px, 0, 0);
}

.ob-slide-prev-leave-to {
  opacity: 0;
  transform: translate3d(10px, 0, 0);
}
</style>
