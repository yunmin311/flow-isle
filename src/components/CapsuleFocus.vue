<script setup lang="ts">
import { computed } from 'vue'
import { useFocusStreakSync, useTimer } from '../composables/useTimer'
import { useTasks } from '../composables/useTasks'
import { useCompanion, resolveIslandCompanionSprite, installCompanionReactionListener } from '../composables/useCompanion'
import { PIXEL_3X5, layoutPixelText } from '../utils/pixelFont'
import CompanionEmote, { type CompanionEmoteKind } from './CompanionEmote.vue'

const { displayTime, phase, breakKind, phaseAccentColor, activeTaskId, activeTaskTitle, activeSubtaskTitle, running, remaining } = useTimer()
const { tasks } = useTasks()
const { selectedCompanion, activeReaction } = useCompanion()

installCompanionReactionListener()
useFocusStreakSync('main')

const props = defineProps<{
  radioPlaying?: boolean
  unreadCount?: number
}>()

const activeTask = computed(() =>
  tasks.value.find(t => t.id === activeTaskId.value),
)
const resolvedTitle = computed(() => {
  if (activeSubtaskTitle.value) return activeSubtaskTitle.value
  return activeTaskTitle.value ?? activeTask.value?.title ?? null
})

const companionSprite = computed(() =>
  resolveIslandCompanionSprite(
    selectedCompanion.value,
    activeReaction.value ? 'focus' : phase.value === 'break' ? 'break' : 'focus',
  ),
)

const companionEmote = computed<CompanionEmoteKind | null>(() => {
  const r = activeReaction.value
  if (r) {
    if (r.kind === 'mail') return 'mail'
    if (r.kind === 'notif') return 'notif'
    return 'heart'
  }
  if (phase.value === 'break') return 'sleep'
  if (props.radioPlaying) return 'music'
  return null
})

// 固定 3px：与 idle 时钟保持一致
const pixelUnit = 3
const pixelTime = computed(() => layoutPixelText(displayTime.value, PIXEL_3X5, pixelUnit, 1))
</script>

<template>
  <div
    class="capsule-focus"
    :data-break-kind="phase === 'break' ? breakKind : undefined"
    :style="{ '--phase-accent': phaseAccentColor }"
  >
    <div class="focus-companion" :class="{ 'is-reacting': Boolean(activeReaction) }">
      <img
        class="companion-pixel"
        :src="companionSprite.url"
        :alt="selectedCompanion.name"
        width="18"
        height="18"
        :style="{
          width: `calc(18px * var(--island-scale, 1))`,
          height: `calc(18px * var(--island-scale, 1))`,
        }"
      />
      <CompanionEmote v-if="companionEmote" :kind="companionEmote" compact />
      <span
        class="phase-pip"
        :class="{ 'is-running': running }"
        aria-hidden="true"
      />
    </div>

    <div class="flex-1 min-w-0">
      <span
        class="font-medium truncate block text-[var(--capsule-text)]"
        :style="{ fontSize: `calc(12.5px * var(--island-scale, 1))` }"
      >{{ resolvedTitle ?? (phase === 'break' ? '休息一下' : '专注中') }}</span>
    </div>

    <div
      class="shrink-0 flex items-center"
      :style="{ gap: `calc(8px * var(--island-scale, 1))` }"
    >
      <svg
        class="capsule-pixel-time"
        :width="pixelTime.width"
        :height="pixelTime.height"
        :viewBox="`0 0 ${pixelTime.width} ${pixelTime.height}`"
        shape-rendering="crispEdges"
        :aria-label="`剩余 ${displayTime}`"
      >
        <rect
          v-for="cell in pixelTime.cells"
          :key="`${cell.x}-${cell.y}`"
          :x="cell.x"
          :y="cell.y"
          :width="pixelUnit"
          :height="pixelUnit"
        />
      </svg>
      <svg
        v-if="!running && remaining > 0"
        class="capsule-pause-icon"
        viewBox="0 0 7 9"
        fill="currentColor"
        shape-rendering="crispEdges"
        aria-label="已暂停"
      >
        <rect x="0" y="0" width="2" height="9" />
        <rect x="5" y="0" width="2" height="9" />
      </svg>
      <div v-if="radioPlaying" class="wave-bars">
        <span class="wave-bar" />
        <span class="wave-bar" />
        <span class="wave-bar" />
      </div>
      <span
        v-if="(props.unreadCount ?? 0) > 0"
        class="focus-unread-pip"
        :aria-label="`${props.unreadCount} 条未读消息`"
      />
    </div>
  </div>
</template>

<style scoped>
.capsule-focus {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  height: 100%;
  padding: 0 calc(14px * var(--island-scale, 1));
  gap: calc(10px * var(--island-scale, 1));
}

.focus-companion {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.companion-pixel {
  display: block;
  image-rendering: pixelated;
  animation: focus-companion-breath 2.4s steps(2, end) infinite;
}

.focus-companion.is-reacting .companion-pixel {
  animation: focus-companion-hop 0.42s steps(2, end) 2;
}

@keyframes focus-companion-breath {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-1px); }
}

@keyframes focus-companion-hop {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-3px); }
}

@media (prefers-reduced-motion: reduce) {
  .companion-pixel {
    animation: none;
  }
}

.phase-pip {
  position: absolute;
  right: -2px;
  bottom: -1px;
  width: 5px;
  height: 5px;
  background-color: var(--phase-accent);
  transition: background-color 420ms ease;
}

.phase-pip.is-running {
  animation: pip-pulse 1.8s steps(2, end) infinite;
}

@keyframes pip-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.45; }
}

.capsule-pixel-time {
  flex-shrink: 0;
  display: block;
  image-rendering: pixelated;
}

.capsule-pixel-time rect {
  fill: var(--phase-accent);
  transition: fill 420ms ease;
}

.capsule-pause-icon {
  width: calc(7px * var(--island-scale, 1));
  height: calc(9px * var(--island-scale, 1));
  color: var(--capsule-muted);
  flex-shrink: 0;
  image-rendering: pixelated;
}

.focus-unread-pip {
  width: calc(5px * var(--island-scale, 1));
  height: calc(5px * var(--island-scale, 1));
  border-radius: 1px;
  background: var(--v2-accent);
  flex-shrink: 0;
}

.wave-bars {
  display: flex;
  align-items: flex-end;
  gap: calc(3px * var(--island-scale, 1));
  height: calc(12px * var(--island-scale, 1));
}

.wave-bar {
  width: calc(3px * var(--island-scale, 1));
  height: calc(12px * var(--island-scale, 1));
  background: var(--phase-accent);
  border-radius: 0;
  opacity: 0.82;
  animation: wave-bounce 1s steps(2, end) infinite;
}

.wave-bar:nth-child(1) {
  animation-delay: 0s;
  clip-path: inset(30% 0 0);
}

.wave-bar:nth-child(2) {
  animation-delay: -0.33s;
  clip-path: inset(0);
}

.wave-bar:nth-child(3) {
  animation-delay: -0.66s;
  clip-path: inset(55% 0 0);
}

@keyframes wave-bounce {
  0%, 100% { clip-path: inset(66% 0 0); }
  50% { clip-path: inset(0); }
}

@media (prefers-reduced-motion: reduce) {
  .phase-pip.is-running,
  .wave-bar {
    animation: none;
  }
}

/* The running ring is a sibling of the capsule content in Island.vue. */
:global(.capsule-shell.ring-break .capsule-body:has(.capsule-focus[data-break-kind="long"]) > .progress-ring) {
  --ring-color: var(--long-break-color, var(--break-color));
}
</style>
