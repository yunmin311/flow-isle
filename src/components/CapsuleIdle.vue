<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from "vue";
import { useTasks } from "../composables/useTasks";
import { useSettings, type UnreadBadgeMode } from "../composables/useSettings";
import { useCompanion, resolveIslandCompanionSprite, installCompanionReactionListener } from "../composables/useCompanion";
import { useIslandState } from "../composables/useIslandState";
import { PIXEL_3X5, layoutPixelText } from "../utils/pixelFont";
import CompanionEmote, { type CompanionEmoteKind } from "./CompanionEmote.vue";

const { recentFocusTasks } = useTasks();
const { settings } = useSettings();
const { selectedCompanion, activeReaction } = useCompanion();
const { state } = useIslandState();

installCompanionReactionListener();

const props = defineProps<{
    radioPlaying?: boolean;
    radioStationName?: string | null;
    unreadCount?: number;
    unreadBadgeMode?: UnreadBadgeMode;
}>();

const isAlert = computed(() => state.value === "alert");
const showMediaLine = computed(() => Boolean(props.radioPlaying && props.radioStationName));
const effectiveBadgeMode = computed<UnreadBadgeMode>(() => props.unreadBadgeMode ?? settings.value.unreadBadgeMode ?? "off");
const hasUnread = computed(() => effectiveBadgeMode.value !== "off" && (props.unreadCount ?? 0) > 0);

const DEFAULT_MOTTOS = [
    "深呼吸，然后开始",
    "专注当下，一次一件事",
    "每一步都算数",
    "你比想象中更有能力",
    "保持节奏，持续前进",
    "休息也是生产力的一部分",
    "今天的努力，明天的底气",
    "把大象切成小块吃",
    "做完比做好更重要",
    "心流就在下一个番茄钟",
];

const mottos = computed(() => {
    const custom = settings.value.idleMottos;
    return custom && custom.length > 0 ? custom : DEFAULT_MOTTOS;
});

function pickRandomMottos(count: number): string[] {
    const pool = [...mottos.value];
    const result: string[] = [];
    for (let i = 0; i < count && pool.length > 0; i++) {
        const idx = Math.floor(Math.random() * pool.length);
        result.push(pool.splice(idx, 1)[0]);
    }
    return result;
}

interface CarouselItem {
    key: string;
    type: "task" | "motto";
    text: string;
    pomodoroCount?: number;
}

const carouselItems = computed<CarouselItem[]>(() => {
    const tasks = recentFocusTasks.value;
    if (tasks.length === 0) {
        return mottos.value.map((m, i) => ({
            key: `motto-${i}`,
            type: "motto" as const,
            text: m,
        }));
    }
    const items: CarouselItem[] = tasks.map((t) => ({
        key: t.id,
        type: "task" as const,
        text: t.title,
        pomodoroCount: t.pomodoroCount,
    }));
    const randomMottos = pickRandomMottos(2);
    randomMottos.forEach((m, i) => {
        items.push({
            key: `motto-r-${i}-${m}`,
            type: "motto" as const,
            text: m,
        });
    });
    return items;
});

const carouselIndex = ref(0);
let carouselTimer: ReturnType<typeof setInterval> | null = null;

// 空闲态右上角实时时钟：对齐到整分钟刷新
const clock = ref("");
const minuteBucket = ref(0);
let clockTimer: ReturnType<typeof setTimeout> | null = null;

function updateClock() {
    const d = new Date();
    clock.value = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    minuteBucket.value = d.getHours() * 60 + d.getMinutes();
}

function scheduleClock() {
    updateClock();
    const d = new Date();
    const delay = (60 - d.getSeconds()) * 1000 - d.getMilliseconds() + 30;
    clockTimer = setTimeout(scheduleClock, delay);
}

// 固定 3px：与 CapsuleFocus 一致
const pixelUnit = 3;
const clockPixels = computed(() => layoutPixelText(clock.value, PIXEL_3X5, pixelUnit, 1));

const companionSprite = computed(() =>
    resolveIslandCompanionSprite(
        selectedCompanion.value,
        activeReaction.value ? "hover" : isAlert.value ? "alert" : "idle",
        minuteBucket.value,
    ),
);

const companionEmote = computed<CompanionEmoteKind | null>(() => {
    const r = activeReaction.value;
    if (r) {
        if (r.kind === "mail") return "mail";
        if (r.kind === "notif") return "notif";
        return "heart";
    }
    if (props.radioPlaying) return "music";
    if (isAlert.value || companionSprite.value.url === selectedCompanion.value.sleepUrl) return "sleep";
    return null;
});

watch(
    () => carouselItems.value.length,
    () => {
        carouselIndex.value = 0;
    },
);

const currentItem = computed(() => {
    const items = carouselItems.value;
    if (items.length === 0) return null;
    return items[carouselIndex.value % items.length];
});

onMounted(() => {
    carouselTimer = setInterval(() => {
        const len = carouselItems.value.length;
        if (len > 1) {
            carouselIndex.value = (carouselIndex.value + 1) % len;
        }
    }, 5000);
    scheduleClock();
});

onUnmounted(() => {
    if (carouselTimer) clearInterval(carouselTimer);
    if (clockTimer) clearTimeout(clockTimer);
});
</script>

<template>
    <div class="capsule-idle" :class="{ 'is-alert': isAlert }">
        <div class="idle-companion" :class="{ 'is-reacting': Boolean(activeReaction) }">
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
            <span v-if="isAlert" class="alert-pip" aria-hidden="true" />
        </div>

        <div class="idle-center">
            <Transition name="carousel" mode="out-in">
                <div v-if="showMediaLine" key="radio-live" class="carousel-line is-media">
                    <span class="media-badge" aria-hidden="true">♪</span>
                    <span
                        class="truncate flex-1 text-[var(--capsule-text)]"
                        :style="{ fontSize: `calc(12px * var(--island-scale, 1))`, fontWeight: 550 }"
                    >{{ props.radioStationName }}</span>
                </div>
                <div v-else-if="currentItem" :key="currentItem.key" class="carousel-line">
                    <template v-if="currentItem.type === 'task'">
                        <span
                            v-if="currentItem.pomodoroCount && currentItem.pomodoroCount > 0"
                            class="pomodoro-pixels shrink-0"
                            :style="{ '--pixel-size': `calc(3px * var(--island-scale, 1))` }"
                        >
                            <i v-for="index in Math.min(currentItem.pomodoroCount, 3)" :key="index" />
                            <span v-if="currentItem.pomodoroCount > 3" class="pomodoro-more">+</span>
                        </span>
                        <span
                            class="truncate flex-1 text-[var(--capsule-text)]"
                            :style="{ fontSize: `calc(12.5px * var(--island-scale, 1))`, fontWeight: 500 }"
                        >{{ currentItem.text }}</span>
                    </template>
                    <template v-else>
                        <span
                            class="truncate text-[var(--capsule-text-dim)]"
                            :style="{ fontSize: `calc(12px * var(--island-scale, 1))` }"
                        >{{ currentItem.text }}</span>
                    </template>
                </div>
            </Transition>
        </div>

        <div class="idle-right">
            <div v-if="props.radioPlaying" class="wave-bars">
                <span class="wave-bar" />
                <span class="wave-bar" />
                <span class="wave-bar" />
            </div>
            <span
                v-if="hasUnread && effectiveBadgeMode === 'count'"
                class="idle-unread-pill"
                :aria-label="`${props.unreadCount} 条未读消息`"
            >
                <i class="unread-dot" aria-hidden="true" />
                <span>{{ (props.unreadCount ?? 0) > 99 ? "99+" : props.unreadCount }}</span>
            </span>
            <span
                v-else-if="hasUnread && effectiveBadgeMode === 'dot'"
                class="idle-unread-dot-only"
                aria-label="有未读消息"
            />
            <svg
                class="idle-clock"
                :width="clockPixels.width"
                :height="clockPixels.height"
                :viewBox="`0 0 ${clockPixels.width} ${clockPixels.height}`"
                shape-rendering="crispEdges"
                :aria-label="clock"
            >
                <rect
                    v-for="cell in clockPixels.cells"
                    :key="`${cell.x}-${cell.y}`"
                    :x="cell.x"
                    :y="cell.y"
                    :width="pixelUnit"
                    :height="pixelUnit"
                />
            </svg>
        </div>
    </div>
</template>

<style scoped>
.capsule-idle {
    display: flex;
    align-items: center;
    gap: calc(10px * var(--island-scale, 1));
    width: 100%;
    height: 100%;
    padding: 0 calc(14px * var(--island-scale, 1));
    overflow: hidden;
}

.idle-companion {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
}

.companion-pixel {
    display: block;
    image-rendering: pixelated;
    animation: idle-companion-breath 2.8s steps(2, end) infinite;
}

.idle-companion.is-reacting .companion-pixel {
    animation: idle-companion-hop 0.42s steps(2, end) 2;
}

@keyframes idle-companion-breath {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-1px); }
}

@keyframes idle-companion-hop {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-3px); }
}

@media (prefers-reduced-motion: reduce) {
    .companion-pixel {
        animation: none;
    }
}

.alert-pip {
    position: absolute;
    right: -2px;
    top: -1px;
    width: 5px;
    height: 5px;
    background: var(--alert-color);
    animation: alert-blink 1.6s steps(2, end) infinite;
}

.idle-center {
    flex: 1;
    min-width: 0;
    overflow: hidden;
}

.carousel-line {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
}

.media-badge {
    font-size: calc(11px * var(--island-scale, 1));
    line-height: 1;
    color: var(--v2-accent);
    flex-shrink: 0;
}

.idle-right {
    display: flex;
    align-items: center;
    flex-shrink: 0;
    gap: calc(6px * var(--island-scale, 1));
}

.idle-unread-pill {
    display: inline-flex;
    align-items: center;
    gap: calc(3px * var(--island-scale, 1));
    padding: calc(1px * var(--island-scale, 1)) calc(5px * var(--island-scale, 1));
    border-radius: 999px;
    background: var(--v2-accent-soft);
    color: var(--v2-accent);
    font-size: calc(10px * var(--island-scale, 1));
    font-weight: 700;
    line-height: 1.3;
    font-variant-numeric: tabular-nums;
}

.unread-dot {
    display: block;
    width: calc(4px * var(--island-scale, 1));
    height: calc(4px * var(--island-scale, 1));
    border-radius: 1px;
    background: var(--v2-accent);
}

.idle-unread-dot-only {
    display: block;
    width: calc(5px * var(--island-scale, 1));
    height: calc(5px * var(--island-scale, 1));
    border-radius: 999px;
    background: var(--v2-accent);
    opacity: 0.85;
    flex-shrink: 0;
}

.pomodoro-pixels {
    display: inline-flex;
    align-items: center;
    gap: calc(3px * var(--island-scale, 1));
    color: var(--idle-color);
    opacity: 0.78;
}

.pomodoro-pixels i {
    display: block;
    width: var(--pixel-size, calc(3px * var(--island-scale, 1)));
    height: var(--pixel-size, calc(3px * var(--island-scale, 1)));
    background: var(--idle-color);
}

.pomodoro-more {
    font-size: calc(9px * var(--island-scale, 1));
    line-height: 1;
}

.idle-clock {
    display: block;
    flex-shrink: 0;
    image-rendering: pixelated;
}

.idle-clock rect {
    fill: var(--focus-color);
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
    background: var(--focus-color);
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

@keyframes alert-blink {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.35; }
}

.carousel-enter-active {
    transition: opacity 320ms cubic-bezier(0.22, 1, 0.36, 1), transform 320ms cubic-bezier(0.22, 1, 0.36, 1);
}

.carousel-leave-active {
    transition: opacity 220ms cubic-bezier(0.4, 0, 0.6, 1), transform 220ms cubic-bezier(0.4, 0, 0.6, 1);
}

.carousel-enter-from {
    opacity: 0;
    transform: translate3d(0, 6px, 0);
}

.carousel-leave-to {
    opacity: 0;
    transform: translate3d(0, -6px, 0);
}

@media (prefers-reduced-motion: reduce) {
    .wave-bar,
    .alert-pip {
        animation: none;
    }

    .carousel-enter-active,
    .carousel-leave-active {
        transition: none;
    }
}
</style>
