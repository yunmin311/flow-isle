<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { emit, emitTo, listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open } from "@tauri-apps/plugin-shell";
import { emailInboxUrl, formatEmailSourceTag } from "../utils/emailLinks";
import { isTransientSocialNotification, isRedundantScreenshotToast } from "../utils/notificationSources";
import { useIslandState } from "../composables/useIslandState";
import { useTimer, type NotificationType } from "../composables/useTimer";
import { useSettings, shouldMirrorSystemNotification, type Settings } from "../composables/useSettings";
import { useCompanion, type CompanionSyncPayload } from "../composables/useCompanion";
import { useDockMode } from "../composables/useDockMode";
import CapsuleIdle from "./CapsuleIdle.vue";
import DockStrip from "./DockStrip.vue";
import CapsuleFocus from "./CapsuleFocus.vue";
import IslandMiniHud from "./IslandMiniHud.vue";
import NotificationBanner from "./NotificationBanner.vue";
import SystemPeekBanner from "./SystemPeekBanner.vue";
import {
    emailNotificationRecordId,
    formatFocusMissedBreakdown,
    formatFocusMissedTitle,
    systemNotificationRecordId,
    useExternalNotificationSilence,
    type EmailHistorySummary,
    type EmailNotificationPayload,
    type FocusMissedSummary,
    type SystemNotificationPayload,
    type ToastAction,
} from "../composables/useNotifications";
import type { ScreenshotRecord } from "../composables/useScreenshots";
import type { IslandFilePreview } from "../composables/useFileShelf";
import type { IslandClipPreview } from "../composables/useClipboardHistory";
import type { IslandQuickTask, TimerStatePayload } from "../composables/useTimerBridge";

const { state, setState, setNotificationVisible } = useIslandState();
const timer = useTimer();
const externalNotificationsSilent = useExternalNotificationSilence();
const { settings, applyExternalSettings } = useSettings();
const { selectedCompanion, applyExternalCompanionState } = useCompanion();
const {
    dockCollapsed,
    dragNear,
    rightClickNonce,
    setIslandInteractive,
    stripProgress,
    stripColor,
    DOCK_STRIP_WINDOW_H,
} = useDockMode();
const showStrip = computed(() => dockCollapsed.value);

let unlisten: (() => void) | null = null;
let unlistenSettings: (() => void) | null = null;
let unlistenCompanion: (() => void) | null = null;
let unlistenPanelMotion: (() => void) | null = null;
let unlistenRadio: (() => void) | null = null;
let unlistenTelemetry: (() => void) | null = null;
let unlistenFileShelf: (() => void) | null = null;
let unlistenFileCopied: (() => void) | null = null;
let unlistenClipPreview: (() => void) | null = null;
let unlistenClipCopied: (() => void) | null = null;
let unlistenOutsideClick: (() => void) | null = null;
let unlistenDragDrop: (() => void) | null = null;
let unlistenNotification: (() => void) | null = null;
let unlistenSystemNotification: (() => void) | null = null;
let unlistenScreenshotCaptured: (() => void) | null = null;
let unlistenTaskReminder: (() => void) | null = null;
let unlistenEmail: (() => void) | null = null;
let unlistenEmailHistory: (() => void) | null = null;
let unlistenFocusMissed: (() => void) | null = null;
let activityTimer: ReturnType<typeof setInterval> | null = null;
let panelStateTimer: ReturnType<typeof setInterval> | null = null;

const radioPlaying = ref(false);
const radioLoading = ref(false);
const radioVolume = ref(50);
const radioStationId = ref<string | null>(null);
const radioStationName = ref<string | null>(null);
const radioStationDesc = ref<string | null>(null);
const nextTaskTitle = ref<string | null>(null);
const quickTasks = ref<IslandQuickTask[]>([]);
const todayPomodoros = ref(0);
const todayFocusMinutes = ref(0);
const fileShelfCount = ref(0);
const fileShelfRecent = ref<IslandFilePreview[]>([]);
const copiedFileId = ref<string | null>(null);
let copiedFileTimer: number | null = null;
const clipCount = ref(0);
const recentClips = ref<IslandClipPreview[]>([]);
const copiedClipId = ref<string | null>(null);
let copiedClipTimer: number | null = null;

// 4-stage magnetic file drop states
const fileDragHover = ref(false);
const dropAbsorbing = ref(false);
const dropSettledLabel = ref<string | null>(null);
let dropAbsorbTimer: number | null = null;
let dropSettledTimer: number | null = null;

// Right-click Dual-Pane Live Card state（右键主动唤出，不再随鼠标悬停误触抢占原灵动岛）
const liveCardOpen = ref(false);
const unreadCount = ref(0);
const unreadBadgeMode = computed(() => settings.value.unreadBadgeMode ?? 'off');
const visibleUnreadCount = computed(() =>
    externalNotificationsSilent.value || unreadBadgeMode.value === 'off' ? 0 : unreadCount.value,
);
const notificationType = ref<NotificationType>(null);
const pendingFocusMissed = ref<FocusMissedSummary | null>(null);
const focusMissedPeekAllowed = ref(false);

// 系统通知镜像的岛内 peek：无按钮、自动消失，点击直接打开对应来源
interface SystemPeekItem {
    key: string;
    external: boolean;
    kind: 'system' | 'email' | 'email-history' | 'task' | 'focus-missed' | 'screenshot' | 'file-stash';
    app: string;
    aumid?: string;
    provider?: string;
    taskId?: string;
    recordId?: string;
    badgeCount?: number;
    thumbnail?: string;
    actions?: ToastAction[];
    title: string;
    body: string;
    receivedAt: number;
}

interface TaskReminderPayload {
    id: string;
    title: string;
    time: string;
    recordId: string;
}
const systemPeek = ref<SystemPeekItem | null>(null);
const systemPeekQueue: SystemPeekItem[] = [];
let systemPeekTimer: number | null = null;
let systemPeekStartedAt = 0;
let systemPeekRemaining = 0;
const SYSTEM_PEEK_MS = 5000;
const SYSTEM_PEEK_QUEUE_LIMIT = 2;
const SYSTEM_PEEK_MAX_AGE_MS = 15000;

const shellRef = ref<HTMLElement | null>(null);
const peekRef = ref<HTMLElement | null>(null);
let layoutObserver: ResizeObserver | null = null;
let layoutThrottleTimer: number | null = null;
let layoutSettleTimer: number | null = null;
let lastReportedLayout = "";

// 舞台固定大小，形变全部在 DOM 内完成；
// 岛的屏幕矩形上报给 Rust，供面板定位 / 悬停 / 点击判定使用。
async function reportLayout() {
    const el = shellRef.value;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let w = r.width;
    let h = r.height;
    let x = r.left;
    const y = r.top;
    // 右键微卡展开动画期间立即上报目标展开矩形，防止动画未落定前点击卡片底部按钮被误判为外部点击
    if (showHoverMorph.value) {
        const targetW = Math.max(w, shellWidth.value);
        const targetH = Math.max(h, shellHeight.value);
        x = r.left + (r.width - targetW) / 2;
        w = targetW;
        h = targetH;
    }
    const sig = `${Math.round(x)},${Math.round(y)},${Math.round(w)},${Math.round(h)}`;
    if (sig === lastReportedLayout) return;
    lastReportedLayout = sig;
    try {
        await invoke("set_island_layout", { x, y, w, h });
    } catch {
        // window closing
    }
}

// 形变动画期间节流上报，避免每帧触发同步 getBoundingClientRect + IPC 造成掉帧
function scheduleLayoutReport() {
    if (layoutThrottleTimer === null) {
        layoutThrottleTimer = window.setTimeout(() => {
            layoutThrottleTimer = null;
            void reportLayout();
        }, 90);
    }
    if (layoutSettleTimer !== null) window.clearTimeout(layoutSettleTimer);
    layoutSettleTimer = window.setTimeout(() => {
        layoutSettleTimer = null;
        void reportLayout();
    }, 360);
}

async function reportPeekLayout() {
    const el = peekRef.value;
    if (!el) return;
    const r = el.getBoundingClientRect();
    try {
        if (r.width <= 0 || r.height <= 0) {
            await invoke("clear_peek_layout");
            return;
        }
        await invoke("set_peek_layout", { x: r.left, y: r.top, w: r.width, h: r.height });
    } catch {
        // window closing
    }
}

// 面板是否打开（用于确保面板可见时舞台始终穿透，不挡住面板顶部按钮）
const panelOpen = ref(false);

// Stage 1: 拖着文件靠近屏幕顶部区域时的磁吸预热态（右键指挥卡展开期绝不触发，避免卡片内点击误收起！）
const dragApproach = computed(
    () => dragNear.value && !liveCardOpen.value && !fileDragHover.value && !panelOpen.value && !showStrip.value,
);

const canShowLiveCard = computed(
    () =>
        !panelOpen.value &&
        !notificationType.value &&
        !systemPeek.value &&
        !fileDragHover.value &&
        !dropAbsorbing.value &&
        !dropSettledLabel.value,
);

const showHoverMorph = computed(() => canShowLiveCard.value && liveCardOpen.value);

function closeLiveCard() {
    liveCardOpen.value = false;
    setIslandInteractive(false);
}

// 右键点击灵动岛：唤出双栏实景微卡
watch(rightClickNonce, (nonce) => {
    if (nonce <= 0) return;
    if (!canShowLiveCard.value) return;
    liveCardOpen.value = !liveCardOpen.value;
});

watch(canShowLiveCard, (allowed) => {
    if (!allowed && liveCardOpen.value) {
        liveCardOpen.value = false;
    }
});

// 右键展开实景微卡或暂存回执期间：临时关闭点击穿透 & 交出 Rust 左右键钩子，让卡片内控件原生精准交互
watch(
    [showHoverMorph, dropSettledLabel, panelOpen],
    ([morphOn, settled, panel]) => {
        const interactive = !panel && (morphOn || Boolean(settled));
        setIslandInteractive(interactive);
    },
    { immediate: true },
);

// 通知横幅出现/消失时上报矩形；延迟一次等过渡动画落地。
watch([notificationType, systemPeek, () => settings.value.islandScale], () => {
    nextTick(reportPeekLayout);
    window.setTimeout(reportPeekLayout, 240);
});

// Watch notification visibility and toggle click-through + resize window
watch([notificationType, systemPeek, panelOpen], () => {
    const visible = notificationType.value !== null || systemPeek.value !== null;
    setNotificationVisible(visible);
    // 点击穿透统一由 useDockMode 的横幅悬停检测管理。
});

// 番茄横幅优先级更高：它出现时收起系统 peek，结束后再补上错过的专注汇总或排队通知
watch(notificationType, (type, prevType) => {
    if (type) {
        closeSystemPeek();
    } else {
        if (prevType === 'focus-done') {
            focusMissedPeekAllowed.value = true;
        }
        nextTick(() => {
            promoteFocusMissedPeek();
            showNextSystemPeek();
        });
    }
});

// 面板打开时收起 peek，避免横幅压在面板上；收起后如仍有专注错过汇总未展示则立即提醒
watch(panelOpen, (open) => {
    if (open) {
        closeSystemPeek(true);
    } else {
        nextTick(promoteFocusMissedPeek);
    }
});

// 点击胶囊打开专注清单；若处于文件暂存回执态则直达「文件」栏
function onCapsuleClick() {
    if (showStrip.value) return;
    if (dropSettledLabel.value) {
        void onDropSettledClick();
        return;
    }
    closeLiveCard();
    void invoke("toggle_panel");
}

function onIslandKeydown(event: KeyboardEvent) {
    if (event.key === "Escape" && liveCardOpen.value) {
        closeLiveCard();
    }
}

// 形变 / 缩放 / 通知后上报新矩形（含单体展开、文件口袋、回执态）
watch(
    [
        showStrip,
        () => activeBaseWidth.value,
        showHoverMorph,
        fileDragHover,
        dragApproach,
        dropSettledLabel,
        notificationType,
        systemPeek,
        () => settings.value.islandScale,
    ],
    () => {
        nextTick(reportLayout);
        window.setTimeout(reportLayout, 230);
    },
);

function playNotificationSound() {
    if (!settings.value.notificationSound) return;
    try {
        const ctx = new AudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = "sine";
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        osc.frequency.setValueAtTime(1100, ctx.currentTime + 0.08);
        osc.frequency.setValueAtTime(880, ctx.currentTime + 0.16);
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.35);
    } catch {
        // Audio not available
    }
}

function clearSystemPeekTimer() {
    if (systemPeekTimer !== null) {
        window.clearTimeout(systemPeekTimer);
        systemPeekTimer = null;
    }
}

function closeSystemPeek(clearQueue = false) {
    clearSystemPeekTimer();
    systemPeek.value = null;
    if (clearQueue) systemPeekQueue.length = 0;
}

function scheduleSystemPeekEnd(ms: number) {
    clearSystemPeekTimer();
    systemPeekStartedAt = Date.now();
    systemPeekRemaining = ms;
    systemPeekTimer = window.setTimeout(() => {
        systemPeekTimer = null;
        systemPeek.value = null;
        showNextSystemPeek();
    }, ms);
}

function showNextSystemPeek() {
    if (systemPeek.value || notificationType.value) return;
    while (systemPeekQueue.length > 0) {
        const next = systemPeekQueue.shift()!;
        if (next.kind !== 'focus-missed' && Date.now() - next.receivedAt > SYSTEM_PEEK_MAX_AGE_MS) continue;
        if (next.external && externalNotificationsSilent.value) continue;
        systemPeek.value = next;
        if (next.kind === 'system') void invoke("notification_delivery_metrics", { stage: "peek", delayMs: Math.max(0, Date.now() - next.receivedAt) }).catch(() => {});
        scheduleSystemPeekEnd(next.kind === 'focus-missed' ? 8000 : SYSTEM_PEEK_MS);
        return;
    }
}

// 悬停暂停自动收起：鼠标移入时冻结剩余时间，移出后继续
function onSystemPeekHold() {
    if (systemPeekTimer === null) return;
    const elapsed = Date.now() - systemPeekStartedAt;
    systemPeekRemaining = Math.max(600, systemPeekRemaining - elapsed);
    clearSystemPeekTimer();
}

function onSystemPeekResume() {
    if (!systemPeek.value || systemPeekTimer !== null) return;
    scheduleSystemPeekEnd(systemPeekRemaining > 0 ? systemPeekRemaining : SYSTEM_PEEK_MS);
}

function pushPeekItem(item: SystemPeekItem) {
    // 面板已打开时不再弹 peek：横幅会盖住面板顶部
    if (panelOpen.value) return;
    if (systemPeek.value?.key === item.key || systemPeekQueue.some(p => p.key === item.key)) return;
    // New external alerts replace an older external banner instead of waiting 5s.
    // Preserve task reminders and a banner being hovered/clicked.
    if (item.external && systemPeek.value?.external && systemPeekTimer !== null && !notificationType.value) {
        closeSystemPeek();
        for (let i = systemPeekQueue.length - 1; i >= 0; i--) {
            if (systemPeekQueue[i].external) systemPeekQueue.splice(i, 1);
        }
    }
    if (systemPeekQueue.length >= SYSTEM_PEEK_QUEUE_LIMIT) {
        systemPeekQueue.shift();
    }
    systemPeekQueue.push(item);
    showNextSystemPeek();
}

watch(externalNotificationsSilent, (silent) => {
    if (!silent) {
        nextTick(promoteFocusMissedPeek);
        return;
    }
    pendingFocusMissed.value = null;
    focusMissedPeekAllowed.value = false;
    for (let index = systemPeekQueue.length - 1; index >= 0; index--) {
        if (systemPeekQueue[index].external || systemPeekQueue[index].kind === 'focus-missed') {
            systemPeekQueue.splice(index, 1);
        }
    }
    if (systemPeek.value?.external || systemPeek.value?.kind === 'focus-missed') {
        closeSystemPeek();
        showNextSystemPeek();
    }
});

function enqueueSystemPeek(payload: SystemNotificationPayload) {
    void invoke("notification_delivery_metrics", { stage: "received", delayMs: Math.max(0, Date.now() - payload.created_ms) }).catch(() => {});
    if (isRedundantScreenshotToast(payload.app, payload.aumid, payload.title, payload.body)) return;
    // 设置页的镜像总开关 / 来源屏蔽
    if (!shouldMirrorSystemNotification(payload.app, payload.aumid)) return;
    if (externalNotificationsSilent.value) return;
    const app = (payload.app ?? "").trim();
    const title = (payload.title ?? "").trim();
    const body = (payload.body ?? "").trim();
    if (!app && !title && !body) return;
    pushPeekItem({
        key: systemNotificationRecordId(payload),
        external: true,
        kind: 'system',
        app,
        aumid: (payload.aumid ?? '').trim() || undefined,
        actions: payload.actions?.length ? payload.actions : undefined,
        title,
        body,
        receivedAt: Date.now(),
    });
}

function onHudToggleTimer() {
    void emitTo("panel", "island-timer-control", "toggle").catch(() => {});
}

function onHudSkipTimer() {
    void emitTo("panel", "island-timer-control", "skip").catch(() => {});
}

function onHudStartTask(taskId: string) {
    void emitTo("panel", "island-start-task", { taskId }).catch(() => {});
}

function onHudCompleteTask(taskId: string) {
    void emitTo("panel", "island-complete-task", { taskId }).catch(() => {});
}

function onHudToggleRadio() {
    void emitTo("panel", "island-radio-control", "toggle").catch(() => {});
}

function onHudPrevRadio() {
    void emitTo("panel", "island-radio-control", "prev").catch(() => {});
}

function onHudNextRadio() {
    void emitTo("panel", "island-radio-control", "next").catch(() => {});
}

function onHudPlayStation(stationId: string) {
    void emitTo("panel", "island-radio-control", `play:${stationId}`).catch(() => {});
}

function onHudSetRadioVolume(vol: number) {
    radioVolume.value = Math.max(0, Math.min(100, Math.round(vol)));
    void emitTo("panel", "island-radio-control", `volume:${radioVolume.value}`).catch(() => {});
}

function onHudCopyFile(id: string) {
    void emitTo("panel", "island-copy-file", { id }).catch(() => {});
}

function onHudOpenFile(id: string) {
    void emitTo("panel", "island-open-file", { id }).catch(() => {});
}

function onHudRevealFile(id: string) {
    void emitTo("panel", "island-reveal-file", { id }).catch(() => {});
}

function onHudCopyClip(id: string) {
    void emitTo("panel", "island-copy-clip", { id }).catch(() => {});
}

async function onHudOpenFiles() {
    closeLiveCard();
    try {
        await emitTo("panel", "open-clipboard", { tab: "files" });
    } finally {
        await invoke("show_panel", { focus: true });
    }
}

function onHudOpenPanel() {
    closeLiveCard();
    void invoke("toggle_panel");
}

function triggerDropAbsorb(paths: string[]) {
    if (!paths.length) return;
    const first = paths[0].split(/[\\/]/).pop() || paths[0];
    const label = paths.length === 1 ? first : `${first} 等 ${paths.length} 个文件`;

    if (dropAbsorbTimer !== null) window.clearTimeout(dropAbsorbTimer);
    if (dropSettledTimer !== null) window.clearTimeout(dropSettledTimer);

    // Stage 3: 弹性吸入脉动 + 光波扩散 (420ms)
    dropAbsorbing.value = true;
    dropSettledLabel.value = label;
    dropAbsorbTimer = window.setTimeout(() => {
        dropAbsorbing.value = false;
        dropAbsorbTimer = null;
    }, 440);

    // Stage 4: 岛内 35px 单行回执 (2.8s 后静默归位)
    dropSettledTimer = window.setTimeout(() => {
        dropSettledLabel.value = null;
        dropSettledTimer = null;
    }, 2800);
}

async function onDropSettledClick() {
    if (dropSettledTimer !== null) {
        window.clearTimeout(dropSettledTimer);
        dropSettledTimer = null;
    }
    dropSettledLabel.value = null;
    setIslandInteractive(false);
    try {
        await emitTo("panel", "open-clipboard", { tab: "files" });
    } finally {
        await invoke("show_panel", { focus: true });
    }
}

function enqueueScreenshotPeek(record: ScreenshotRecord) {
    if (!record?.id || !record.thumbnail) return;
    pushPeekItem({
        key: `shot-${record.id}`,
        external: false,
        kind: 'screenshot',
        app: '剪贴板 · 截图',
        thumbnail: record.thumbnail,
        title: '截图已收入剪贴板',
        body: `${record.width} × ${record.height} · 点击打开截图暂存`,
        receivedAt: Date.now(),
    });
}

function enqueueTaskReminder(payload: TaskReminderPayload) {
    const title = (payload.title ?? "").trim();
    if (!title) return;
    playNotificationSound();
    pushPeekItem({
        key: payload.recordId,
        external: false,
        kind: 'task',
        app: "每日任务",
        taskId: payload.id,
        title,
        body: `${payload.time} 到点了`,
        receivedAt: Date.now(),
    });
}

function enqueueEmailPeek(payload: EmailNotificationPayload) {
    if (payload.historical) return;
    if (externalNotificationsSilent.value) return;
    const subject = (payload.subject ?? "").trim() || "(无主题)";
    const from = (payload.from ?? "").trim() || "未知发件人";
    const mailbox = formatEmailSourceTag(payload.account_address, payload.provider);
    playNotificationSound();
    pushPeekItem({
        key: emailNotificationRecordId(payload),
        external: true,
        kind: 'email',
        app: mailbox,
        provider: payload.provider,
        title: subject,
        body: from,
        receivedAt: Date.now(),
    });
}

function handleFocusMissedReady(payload: FocusMissedSummary | null) {
    if (!payload || payload.total <= 0) {
        pendingFocusMissed.value = null;
        focusMissedPeekAllowed.value = false;
        for (let i = systemPeekQueue.length - 1; i >= 0; i--) {
            if (systemPeekQueue[i].kind === 'focus-missed') systemPeekQueue.splice(i, 1);
        }
        if (systemPeek.value?.kind === 'focus-missed') {
            closeSystemPeek();
            showNextSystemPeek();
        }
        return;
    }
    pendingFocusMissed.value = payload;
    // 自然完成时会先展示 focus-done 横幅，等用户选择休息/退出后再弹出独立错过汇总通知
    focusMissedPeekAllowed.value = !payload.phaseCompleted;
    if (focusMissedPeekAllowed.value) {
        nextTick(promoteFocusMissedPeek);
    }
}

function promoteFocusMissedPeek() {
    const summary = pendingFocusMissed.value;
    if (!summary || summary.total <= 0 || !focusMissedPeekAllowed.value) return;
    if (panelOpen.value || notificationType.value || externalNotificationsSilent.value) return;
    pendingFocusMissed.value = null;
    focusMissedPeekAllowed.value = false;
    const breakdown = formatFocusMissedBreakdown(summary);
    const title = formatFocusMissedTitle(summary);
    const body = summary.latestLabel
        ? `${breakdown} · ${summary.latestLabel}`
        : `${breakdown} · 点击查看通知中心`;
    if (systemPeek.value && systemPeekTimer !== null) {
        closeSystemPeek();
    }
    for (let i = systemPeekQueue.length - 1; i >= 0; i--) {
        if (systemPeekQueue[i].kind === 'focus-missed' || systemPeekQueue[i].external) {
            systemPeekQueue.splice(i, 1);
        }
    }
    systemPeekQueue.unshift({
        key: summary.id,
        external: false,
        kind: 'focus-missed',
        app: '专注错过',
        recordId: summary.latestRecordId,
        badgeCount: summary.total,
        title,
        body,
        receivedAt: Date.now(),
    });
    showNextSystemPeek();
}

function enqueueEmailHistoryPeek(payload: EmailHistorySummary) {
    if (externalNotificationsSilent.value || !payload.count) return;
    pushPeekItem({
        key: payload.recordId,
        external: true,
        kind: 'email-history',
        app: "邮件同步",
        title: `已补收 ${payload.count} 封邮件`,
        body: `来自 ${payload.accounts} 个邮箱 · 点击查看通知中心`,
        receivedAt: Date.now(),
    });
}

async function openNotificationFallback(recordId?: string) {
    try {
        await emitTo("panel", "open-notifications", { recordId, openSource: true });
    } finally {
        await invoke("show_panel", { focus: true });
    }
}

async function onSystemPeekAction(act: ToastAction) {
    const item = systemPeek.value;
    if (!item) return;
    closeSystemPeek(true);
    if (act.activation_type === "protocol" && act.arguments) {
        try {
            await open(act.arguments);
            return;
        } catch {
            // Fall through to opening source app
        }
    }
    try {
        await invoke("activate_notification_source", { app: item.app, aumid: item.aumid ?? "" });
    } catch {
        await openNotificationFallback(item.key);
    }
}

async function onSystemPeekOpen() {
    const item = systemPeek.value;
    if (!item) return;
    const recordId = item.key;
    closeSystemPeek(true);

    if (item.kind === "screenshot" || item.kind === "file-stash") {
        try {
            await emitTo("panel", "open-clipboard", {
                tab: item.kind === "file-stash" ? "files" : "images",
            });
        } finally {
            await invoke("show_panel", { focus: true });
        }
        return;
    }

    if (item.kind === "focus-missed") {
        try {
            await emitTo("panel", "open-notifications", {
                recordId: item.recordId,
                openSource: false,
                focusMissed: true,
            });
        } finally {
            await invoke("show_panel", { focus: true });
        }
        return;
    }

    if (item.kind === "email-history") {
        try {
            await emitTo("panel", "open-notifications", { recordId, openSource: false });
        } finally {
            await invoke("show_panel", { focus: true });
        }
        return;
    }

    // Chat reminders have no notification-center record, including on failure.
    if (item.kind === "system" && isTransientSocialNotification(item.app, item.aumid)) {
        try {
            await invoke("activate_notification_source", { app: item.app, aumid: item.aumid ?? "" });
        } catch {
            pushPeekItem({ ...item, title: `无法打开 ${item.app}`, body: "请从系统托盘打开应用，或点击重试", receivedAt: Date.now() });
        }
        return;
    }

    // 系统通知：直接激活来源应用，不先打开面板
    if (item.kind === "system" && item.aumid) {
        try {
            await invoke("activate_notification_source", { app: item.app, aumid: item.aumid });
            return;
        } catch {
            // 来源无法激活时回落到通知中心，并保留错误提示
        }
    }

    // 邮件：直接打开对应服务商网页收件箱
    if (item.kind === "email") {
        const url = emailInboxUrl(item.provider);
        if (url) {
            try {
                await open(url);
                return;
            } catch {
                // 浏览器打开失败时回落到记录
            }
        }
    }

    // 任务提醒：直接落到任务详情；仍需面板承载
    if (item.kind === "task" && item.taskId) {
        try {
            await emitTo("panel", "open-task", { taskId: item.taskId });
            await invoke("show_panel", { focus: true });
            return;
        } catch {
            // 任务不存在或面板不可用时回落到通知中心
        }
    }

    await openNotificationFallback(recordId);
}

async function onNotifOpen() {
    // 打开计时区不等于选择休息/专注，保留待确认的计时状态。
    try {
        await emitTo("panel", "open-notifications", { destination: "timer" });
    } finally {
        await invoke("show_panel", { focus: true });
    }
}

function onNotifConfirm() {
    notificationType.value = null;
    emit("notification-action", "confirm");
}

function onNotifExtend() {
    pendingFocusMissed.value = null;
    focusMissedPeekAllowed.value = false;
    notificationType.value = null;
    emit("notification-action", "extend");
}

function onNotifDismiss() {
    notificationType.value = null;
    emit("notification-action", "dismiss");
}

let panelMotionTimer: number | null = null;
let ringHandoffTimer: number | null = null;
let countdownTimer: number | null = null;
let countdownEndAt = 0;
const ringPourFromStrip = ref(false);

const BASE_WIDTH = 304;
const BASE_HEIGHT = 35;
const panelMotionState = ref<"idle" | "opening" | "closing">("idle");

// 多态实时灵动岛宽度：静谧待机最纤巧，专注/电台/未读脉冲时自然舒展
const activeBaseWidth = computed(() => {
    if (state.value === "focus" || state.value === "break") return 336;
    if (radioPlaying.value || visibleUnreadCount.value > 0) return 332;
    if (state.value === "alert") return 314;
    return BASE_WIDTH;
});

const capsuleWidth = computed(() => activeBaseWidth.value * (settings.value.islandScale ?? 1));
const capsuleHeight = computed(() => BASE_HEIGHT * (settings.value.islandScale ?? 1));
const capsuleRadius = computed(() => capsuleHeight.value / 2);
// 刘海宽度：窗口与玻璃层必须严格贴合，杜绝外侧光晕
const NOTCH_WIDTH = 160;
const notchWidth = computed(() => NOTCH_WIDTH * (settings.value.islandScale ?? 1));

const cardScale = computed(() => Math.min(settings.value.islandScale ?? 1, 1.12));

// 单体物理形变目标尺寸（右键详尽双栏指挥卡 / 四段磁吸文件口袋 / 内联回执）
const shellWidth = computed(() => {
    const scale = settings.value.islandScale ?? 1;
    if (showStrip.value) return notchWidth.value;
    if (fileDragHover.value) return 368 * scale;
    if (showHoverMorph.value) return 486 * cardScale.value;
    if (dragApproach.value) return (activeBaseWidth.value + 22) * scale;
    if (dropSettledLabel.value) return 348 * scale;
    return capsuleWidth.value;
});

const shellHeight = computed(() => {
    const scale = settings.value.islandScale ?? 1;
    if (showStrip.value) return DOCK_STRIP_WINDOW_H * scale;
    if (fileDragHover.value) return 94 * scale;
    if (showHoverMorph.value) return 238 * cardScale.value;
    if (dragApproach.value) return (BASE_HEIGHT + 7) * scale;
    return capsuleHeight.value;
});

const shellBorderRadius = computed(() => {
    const scale = settings.value.islandScale ?? 1;
    if (showStrip.value) return "0 0 10px 10px";
    if (fileDragHover.value) return `${24 * scale}px`;
    if (showHoverMorph.value) return `${22 * cardScale.value}px`;
    if (dragApproach.value) return `${((BASE_HEIGHT + 7) / 2) * scale}px`;
    return `${capsuleRadius.value}px`;
});

const formattedClock = computed(() => {
    const sec = Math.max(0, Math.floor(timer.remaining.value));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
});

const progressScale = computed(() => {
    if (state.value === "idle" || state.value === "alert") return 0;
    const v = timer.progress.value;
    if (Number.isNaN(v) || v <= 0) return 0;
    if (v >= 1) return 1;
    return v;
});

const ringBoxWidth = computed(() => Math.max(2, capsuleWidth.value - 2));
const ringBoxHeight = computed(() => Math.max(2, capsuleHeight.value - 2));

const ringPath = computed(() => {
    const w = ringBoxWidth.value;
    const h = ringBoxHeight.value;
    const scale = settings.value.islandScale ?? 1;
    const inset = Math.max(1.25, 1.5 * scale);
    const left = inset;
    const top = inset;
    const right = w - inset;
    const bottom = h - inset;
    const innerRadius = Math.max(0, capsuleRadius.value - 1);
    const r = Math.max(0, Math.min((right - left) / 2, (bottom - top) / 2, innerRadius - inset));
    const cx = w / 2;
    return `M ${cx} ${top} H ${right - r} A ${r} ${r} 0 0 1 ${right} ${top + r} V ${bottom - r} A ${r} ${r} 0 0 1 ${right - r} ${bottom} H ${left + r} A ${r} ${r} 0 0 1 ${left} ${bottom - r} V ${top + r} A ${r} ${r} 0 0 1 ${left + r} ${top} Z`;
});

const ringColor = computed(() => {
    if (timer.phase.value === "focus" && timer.running.value)
        return "var(--focus-color)";
    if (timer.phase.value === "break" && timer.running.value)
        return "var(--break-color)";
    return "transparent";
});

watch(
    () => showStrip.value,
    (nowStrip, wasStrip) => {
        if (ringHandoffTimer !== null) {
            window.clearTimeout(ringHandoffTimer);
            ringHandoffTimer = null;
        }
        if (wasStrip === true && !nowStrip && (state.value === "focus" || state.value === "break" || timer.running.value)) {
            ringPourFromStrip.value = true;
            ringHandoffTimer = window.setTimeout(() => {
                ringPourFromStrip.value = false;
                ringHandoffTimer = null;
            }, 520);
        } else if (nowStrip) {
            ringPourFromStrip.value = false;
        }
    },
);

function runPanelMotion(phase: "open" | "close") {
    if (panelMotionTimer) {
        window.clearTimeout(panelMotionTimer);
    }
    panelMotionState.value = phase === "open" ? "opening" : "closing";
    panelMotionTimer = window.setTimeout(() => {
        panelMotionState.value = "idle";
        panelMotionTimer = null;
    }, phase === "open" ? 185 : 145);
}

function stopLocalCountdown() {
    if (countdownTimer !== null) {
        window.clearInterval(countdownTimer);
        countdownTimer = null;
    }
}

function syncRemainingFromEndAt() {
    if (countdownEndAt <= 0) return;
    const msLeft = countdownEndAt - Date.now();
    timer.remaining.value = Math.max(0, Math.ceil(msLeft / 1000));
}

function startLocalCountdown(endAt: number) {
    countdownEndAt = endAt;
    syncRemainingFromEndAt();
    if (countdownTimer !== null) return;
    countdownTimer = window.setInterval(syncRemainingFromEndAt, 200);
}

onMounted(async () => {
    window.addEventListener("keydown", onIslandKeydown);
    invoke("set_click_through", { ignore: true });

    // 空闲检测喂食：岛窗口是点击穿透的收不到输入，
    // 用 Rust 光标轮询探测系统级活动，派发合成事件重置 useIdle（5 分钟阈值，1s 采样足够且省 IPC）
    let activityInFlight = false;
    activityTimer = setInterval(async () => {
        if (activityInFlight) return;
        activityInFlight = true;
        try {
            if (await invoke<boolean>("cursor_active")) {
                window.dispatchEvent(new MouseEvent("mousemove"));
            }
        } catch {
            // ignore
        } finally {
            activityInFlight = false;
        }
    }, 1000);

    // 面板可见状态以 Rust 为准兜底同步，避免漏掉 close 事件后永久吞掉 peek。
    let panelStateInFlight = false;
    panelStateTimer = setInterval(async () => {
        if (panelStateInFlight) return;
        panelStateInFlight = true;
        try {
            const visible = await invoke<boolean>("is_panel_visible");
            if (panelOpen.value !== visible) panelOpen.value = visible;
        } catch {
            // ignore
        } finally {
            panelStateInFlight = false;
        }
    }, 3000);

    await nextTick();
    reportLayout();
    if (typeof ResizeObserver !== "undefined" && shellRef.value) {
        layoutObserver = new ResizeObserver(() => scheduleLayoutReport());
        layoutObserver.observe(shellRef.value);
    }

    unlisten = await listen<TimerStatePayload>(
        "timer-state-update",
        ({ payload }) => {
            timer.totalDuration.value = payload.totalDuration;
            timer.running.value = payload.running;
            timer.activeTaskId.value = payload.activeTaskId;
            timer.activeTaskTitle.value = payload.activeTaskTitle ?? null;
            timer.activeSubtaskId.value = payload.activeSubtaskId ?? null;
            timer.activeSubtaskTitle.value = payload.activeSubtaskTitle ?? null;
            if (payload.nextTaskTitle !== undefined) {
                nextTaskTitle.value = payload.nextTaskTitle ?? null;
            }
            if (Array.isArray(payload.quickTasks)) {
                quickTasks.value = payload.quickTasks.slice(0, 5);
            }
            if (typeof payload.todayPomodoros === "number") {
                todayPomodoros.value = Math.max(0, payload.todayPomodoros);
            }
            if (typeof payload.todayFocusMinutes === "number") {
                todayFocusMinutes.value = Math.max(0, payload.todayFocusMinutes);
            }
            if (payload.phase !== timer.phase.value) {
                timer.phase.value = payload.phase;
            }
            if (payload.running) {
                startLocalCountdown(payload.syncedAt + payload.remaining * 1000);
            } else {
                stopLocalCountdown();
                countdownEndAt = 0;
                timer.remaining.value = payload.remaining;
            }

            if (payload.running && payload.phase === "focus") {
                setState("focus");
            } else if (payload.running && payload.phase === "break") {
                setState("break");
            } else if (
                !payload.running &&
                !payload.activeTaskId &&
                state.value !== "idle" &&
                state.value !== "alert"
            ) {
                setState("idle");
            }
        },
    );

    // 拉取 panel 当前计时快照，避免窗口晚启动时错过状态。
    emit("timer-state-request").catch(() => {});

    unlistenCompanion = await listen<CompanionSyncPayload>(
        "companion-state-update",
        ({ payload }) => {
            if (payload) applyExternalCompanionState(payload);
        },
    );
    emit("companion-state-request").catch(() => {});

    unlistenSettings = await listen<Settings>("settings-changed", ({ payload }) => {
        applyExternalSettings(payload);
        nextTick(reportLayout);
    });

    unlistenPanelMotion = await listen<string>("island-panel-motion", ({ payload }) => {
        if (payload === "open" || payload === "close") {
            panelOpen.value = payload === "open";
            runPanelMotion(payload);
        }
    });

    unlistenRadio = await listen<{
        playing: boolean;
        loading?: boolean;
        volume?: number;
        stationId: string | null;
        stationName?: string | null;
        stationDesc?: string | null;
    }>("radio-state-update", ({ payload }) => {
        radioPlaying.value = Boolean(payload?.playing);
        radioLoading.value = Boolean(payload?.loading);
        if (typeof payload?.volume === "number" && Number.isFinite(payload.volume)) {
            radioVolume.value = Math.max(0, Math.min(100, Math.round(payload.volume)));
        }
        radioStationId.value = payload?.stationId ?? null;
        radioStationName.value = payload?.stationName ?? null;
        radioStationDesc.value = payload?.stationDesc ?? null;
    });
    emit("radio-state-request").catch(() => {});

    unlistenTelemetry = await listen<{ unreadCount?: number }>("island-telemetry-update", ({ payload }) => {
        unreadCount.value = Math.max(0, Number(payload?.unreadCount ?? 0));
    });
    emit("island-telemetry-request").catch(() => {});

    unlistenFileShelf = await listen<{ count?: number; recentFiles?: IslandFilePreview[] }>("file-shelf-update", ({ payload }) => {
        fileShelfCount.value = Math.max(0, Number(payload?.count ?? 0));
        if (Array.isArray(payload?.recentFiles)) {
            fileShelfRecent.value = payload.recentFiles.slice(0, 8);
        }
    });
    emit("file-shelf-request").catch(() => {});

    unlistenFileCopied = await listen<{ ok?: boolean; id?: string }>("island-file-copied", ({ payload }) => {
        if (!payload?.ok || !payload.id) return;
        copiedFileId.value = payload.id;
        if (copiedFileTimer !== null) window.clearTimeout(copiedFileTimer);
        copiedFileTimer = window.setTimeout(() => {
            copiedFileId.value = null;
            copiedFileTimer = null;
        }, 1500);
    });

    unlistenClipPreview = await listen<{ count?: number; recentClips?: IslandClipPreview[] }>("clipboard-preview-update", ({ payload }) => {
        clipCount.value = Math.max(0, Number(payload?.count ?? 0));
        if (Array.isArray(payload?.recentClips)) {
            recentClips.value = payload.recentClips.slice(0, 8);
        }
    });
    emit("clipboard-preview-request").catch(() => {});

    unlistenClipCopied = await listen<{ ok?: boolean; id?: string }>("island-clip-copied", ({ payload }) => {
        if (!payload?.ok || !payload.id) return;
        copiedClipId.value = payload.id;
        if (copiedClipTimer !== null) window.clearTimeout(copiedClipTimer);
        copiedClipTimer = window.setTimeout(() => {
            copiedClipId.value = null;
            copiedClipTimer = null;
        }, 1500);
    });

    // 右键展开实景微卡后，点击桌面/其它应用任意位置即顺滑收起（不吞掉外部点击）
    unlistenOutsideClick = await listen("island-outside-click", () => {
        if (liveCardOpen.value) {
            closeLiveCard();
        }
    });

    // 灵动岛四段磁吸文件拖拽接管：预热 → 口袋展开 → 吸入脉动 → 岛内轻量回执
    try {
        unlistenDragDrop = await getCurrentWebview().onDragDropEvent((event) => {
            const payload = event.payload;
            if (payload.type === "enter" || payload.type === "over") {
                fileDragHover.value = true;
                closeLiveCard();
            } else if (payload.type === "drop") {
                fileDragHover.value = false;
                if (payload.paths?.length) {
                    void emitTo("panel", "stash-dropped-files", { paths: payload.paths }).catch(() => {});
                    triggerDropAbsorb(payload.paths);
                }
            } else {
                fileDragHover.value = false;
            }
        });
    } catch {
        // drag-drop unavailable outside Tauri
    }

    unlistenNotification = await listen<NotificationType>("notification-show", ({ payload }) => {
        notificationType.value = payload;
        if (payload) playNotificationSound();
    });

    // 系统通知镜像：短暂在岛内 peek，无按钮，点击进通知中心
    unlistenSystemNotification = await listen<SystemNotificationPayload>(
        "system-notification",
        ({ payload }) => {
            if (payload) enqueueSystemPeek(payload);
        },
    );

    unlistenScreenshotCaptured = await listen<ScreenshotRecord>(
        "screenshot-captured",
        ({ payload }) => {
            if (payload) enqueueScreenshotPeek(payload);
        },
    );

    // 每日任务到点提醒：和系统通知共用同一套 peek 队列
    unlistenTaskReminder = await listen<TaskReminderPayload>(
        "task-reminder",
        ({ payload }) => {
            if (payload) enqueueTaskReminder(payload);
        },
    );

    // 邮件通知：同样走 peek 队列
    unlistenEmail = await listen<EmailNotificationPayload>(
        "email-notification",
        ({ payload }) => {
            if (payload) enqueueEmailPeek(payload);
        },
    );
    unlistenEmailHistory = await listen<EmailHistorySummary>("email-history-ready", ({ payload }) => {
        if (payload) enqueueEmailHistoryPeek(payload);
    });
    unlistenFocusMissed = await listen<FocusMissedSummary | null>("focus-missed-ready", ({ payload }) => {
        handleFocusMissedReady(payload ?? null);
    });
    await invoke("email_listener_ready");
});

onUnmounted(() => {
    window.removeEventListener("keydown", onIslandKeydown);
    if (activityTimer !== null) clearInterval(activityTimer);
    if (panelStateTimer !== null) clearInterval(panelStateTimer);
    if (layoutThrottleTimer !== null) window.clearTimeout(layoutThrottleTimer);
    if (layoutSettleTimer !== null) window.clearTimeout(layoutSettleTimer);
    if (copiedFileTimer !== null) window.clearTimeout(copiedFileTimer);
    if (copiedClipTimer !== null) window.clearTimeout(copiedClipTimer);
    if (dropAbsorbTimer !== null) window.clearTimeout(dropAbsorbTimer);
    if (dropSettledTimer !== null) window.clearTimeout(dropSettledTimer);
    layoutObserver?.disconnect();
    clearSystemPeekTimer();
    systemPeekQueue.length = 0;
    setIslandInteractive(false);
    void invoke("clear_peek_layout").catch(() => {});
    unlisten?.();
    unlistenSettings?.();
    unlistenCompanion?.();
    unlistenPanelMotion?.();
    unlistenRadio?.();
    unlistenTelemetry?.();
    unlistenFileShelf?.();
    unlistenFileCopied?.();
    unlistenClipPreview?.();
    unlistenClipCopied?.();
    unlistenOutsideClick?.();
    unlistenDragDrop?.();
    unlistenNotification?.();
    unlistenSystemNotification?.();
    unlistenScreenshotCaptured?.();
    unlistenTaskReminder?.();
    unlistenEmail?.();
    unlistenEmailHistory?.();
    unlistenFocusMissed?.();
    stopLocalCountdown();
    if (panelMotionTimer) {
        window.clearTimeout(panelMotionTimer);
    }
    if (ringHandoffTimer !== null) {
        window.clearTimeout(ringHandoffTimer);
    }
});
</script>

<template>
    <div class="island-container w-full h-full flex items-start justify-center">
        <div class="island-stack">
            <div
                class="capsule-motion"
                :class="{
                    'panel-launching': panelMotionState === 'opening',
                    'panel-receiving': panelMotionState === 'closing',
                    'is-drop-absorbing': dropAbsorbing,
                    'animating': panelMotionState !== 'idle' || dropAbsorbing,
                }"
            >
                <div
                    ref="shellRef"
                    class="capsule-shell relative flex items-center justify-center"
                    @click="onCapsuleClick"
                    @contextmenu.prevent="showHoverMorph ? closeLiveCard() : undefined"
                    :class="{
                        'ring-focus':
                            timer.phase.value === 'focus' && timer.running.value,
                        'ring-break':
                            timer.phase.value === 'break' && timer.running.value,
                        'mode-media': radioPlaying && state === 'idle',
                        'mode-alert': state === 'alert',
                        'has-unread': visibleUnreadCount > 0 && state === 'idle',
                        'strip-mode': showStrip,
                        'is-hover-morph': showHoverMorph,
                        'is-drag-approach': dragApproach,
                        'is-file-pocket': fileDragHover,
                        'is-drop-settled': Boolean(dropSettledLabel),
                    }"
                    :style="{
                        '--ring-progress': progressScale,
                        '--ring-color': ringColor,
                        '--ring-opacity': timer.running.value ? 1 : 0.35,
                        '--island-scale': settings.islandScale ?? 1,
                        width: shellWidth + 'px',
                        height: shellHeight + 'px',
                        borderRadius: shellBorderRadius,
                    }"
                >
                    <Transition name="strip-morph">
                        <DockStrip
                            v-if="showStrip"
                            class="strip-layer"
                            :progress="stripProgress"
                            :color="stripColor"
                            :scale="settings.islandScale ?? 1"
                            :radio-playing="radioPlaying"
                            :unread-count="visibleUnreadCount"
                        />
                    </Transition>
                    <Transition name="capsule-body-morph">
                        <div v-if="!showStrip" class="capsule-body absolute inset-0">
                            <Transition name="pocket-swap">
                                <!-- Stage 2: 磁吸文件口袋（本体直接形变展开） -->
                                <div v-if="fileDragHover" key="pocket" class="drop-pocket-surface" role="status">
                                    <svg class="drop-pocket-dash" viewBox="0 0 368 94" preserveAspectRatio="none" aria-hidden="true">
                                        <rect x="6" y="6" width="356" height="82" rx="18" />
                                    </svg>
                                    <div class="drop-pocket-companion">
                                        <img
                                            :src="selectedCompanion.sitUrl"
                                            :alt="selectedCompanion.name"
                                            class="drop-companion-sprite"
                                            draggable="false"
                                        />
                                        <span class="drop-pocket-spark" aria-hidden="true">✦</span>
                                    </div>
                                    <div class="drop-pocket-copy">
                                        <strong>松手放入文件口袋</strong>
                                        <span>零拷贝暂存 · 随时一键复制粘贴</span>
                                    </div>
                                </div>

                                <!-- Stage 4: 岛内 35px 单行暂存回执（点击直达剪贴板「文件」栏） -->
                                <div v-else-if="dropSettledLabel" key="settled" class="drop-settled-bar" role="status">
                                    <span class="settled-check" aria-hidden="true">✓</span>
                                    <span class="settled-text">已暂存 · {{ dropSettledLabel }}</span>
                                    <span class="settled-action">查看 ›</span>
                                </div>

                                <!-- 右键详尽双栏指挥卡（右键主动唤出，不抢占日常悬停胶囊） -->
                                <IslandMiniHud
                                    v-else-if="showHoverMorph"
                                    key="nook"
                                    :scale="cardScale"
                                    :phase="timer.phase.value"
                                    :running="timer.running.value"
                                    :has-active-session="Boolean(timer.activeTaskId.value || timer.remaining.value < timer.totalDuration.value)"
                                    :formatted-time="formattedClock"
                                    :progress="progressScale"
                                    :active-task-id="timer.activeTaskId.value"
                                    :active-task-title="timer.activeTaskTitle.value"
                                    :active-subtask-title="timer.activeSubtaskTitle.value"
                                    :next-task-title="nextTaskTitle"
                                    :quick-tasks="quickTasks"
                                    :today-pomodoros="todayPomodoros"
                                    :today-focus-minutes="todayFocusMinutes"
                                    :companion-avatar-url="selectedCompanion.sitUrl"
                                    :companion-name="selectedCompanion.name"
                                    :radio-playing="radioPlaying"
                                    :radio-loading="radioLoading"
                                    :radio-volume="radioVolume"
                                    :radio-station-id="radioStationId"
                                    :radio-station-name="radioStationName"
                                    :radio-station-desc="radioStationDesc"
                                    :file-count="fileShelfCount"
                                    :recent-files="fileShelfRecent"
                                    :copied-file-id="copiedFileId"
                                    :clip-count="clipCount"
                                    :recent-clips="recentClips"
                                    :copied-clip-id="copiedClipId"
                                    @toggle-timer="onHudToggleTimer"
                                    @skip-timer="onHudSkipTimer"
                                    @start-task="onHudStartTask"
                                    @complete-task="onHudCompleteTask"
                                    @toggle-radio="onHudToggleRadio"
                                    @prev-radio="onHudPrevRadio"
                                    @next-radio="onHudNextRadio"
                                    @play-station="onHudPlayStation"
                                    @set-radio-volume="onHudSetRadioVolume"
                                    @copy-file="onHudCopyFile"
                                    @open-file="onHudOpenFile"
                                    @reveal-file="onHudRevealFile"
                                    @copy-clip="onHudCopyClip"
                                    @open-files="onHudOpenFiles"
                                    @open-panel="onHudOpenPanel"
                                    @close="closeLiveCard"
                                />

                                <!-- 常规态 / 靠近预热态 -->
                                <div v-else key="normal" class="capsule-morph-stack">
                                    <div class="capsule-top-row">
                                        <Transition name="island-phase">
                                            <CapsuleIdle
                                                v-if="state === 'idle' || state === 'alert'"
                                                key="idle"
                                                :radio-playing="radioPlaying"
                                                :radio-station-name="radioStationName"
                                                :unread-count="visibleUnreadCount"
                                                :unread-badge-mode="unreadBadgeMode"
                                            />
                                            <CapsuleFocus
                                                v-else-if="state === 'focus' || state === 'break'"
                                                key="focus"
                                                :radio-playing="radioPlaying"
                                                :unread-count="visibleUnreadCount"
                                            />
                                        </Transition>
                                        <svg
                                            v-if="!dragApproach"
                                            class="progress-ring"
                                            :viewBox="`0 0 ${ringBoxWidth} ${ringBoxHeight}`"
                                            :style="{ width: `${ringBoxWidth}px`, height: `${ringBoxHeight}px` }"
                                            preserveAspectRatio="none"
                                            aria-hidden="true"
                                        >
                                            <path
                                                v-if="state === 'focus' || state === 'break'"
                                                class="ring-track"
                                                :d="ringPath"
                                                pathLength="1"
                                            />
                                            <path
                                                class="ring-progress"
                                                :class="{ 'ring-pouring': ringPourFromStrip }"
                                                :d="ringPath"
                                                pathLength="1"
                                            />
                                        </svg>
                                    </div>
                                </div>
                            </Transition>

                            <!-- Stage 3: 松手吸入微光波纹 -->
                            <span v-if="dropAbsorbing" class="drop-absorb-ripple" aria-hidden="true" />
                        </div>
                    </Transition>
                </div>
            </div>
            <div ref="peekRef" class="peek-layer">
                <NotificationBanner
                    :type="notificationType"
                    :scale="settings.islandScale ?? 1"
                    :missed-summary="pendingFocusMissed"
                    @open="onNotifOpen"
                    @confirm="onNotifConfirm"
                    @extend="onNotifExtend"
                    @dismiss="onNotifDismiss"
                />
                <SystemPeekBanner
                    :data="systemPeek"
                    :scale="settings.islandScale ?? 1"
                    @open="onSystemPeekOpen"
                    @action="onSystemPeekAction"
                    @hold="onSystemPeekHold"
                    @resume="onSystemPeekResume"
                />
            </div>
        </div>
    </div>
</template>

<style scoped>
.strip-layer {
    position: absolute;
    inset: 0;
    transform-origin: center top;
}

.strip-morph-enter-active {
    transition: opacity 130ms var(--ease-out-crisp, cubic-bezier(0.16, 1, 0.3, 1)), transform 145ms var(--ease-out-crisp, cubic-bezier(0.16, 1, 0.3, 1));
}

.strip-morph-leave-active {
    transition: opacity 95ms var(--ease-exit, cubic-bezier(0.32, 0, 0.67, 0)), transform 110ms var(--ease-exit, cubic-bezier(0.32, 0, 0.67, 0));
}

.strip-morph-enter-from {
    opacity: 0;
    transform: translate3d(0, 2px, 0) scaleX(1.12) scaleY(0.85);
}

.strip-morph-leave-to {
    opacity: 0;
    transform: translate3d(0, -3px, 0) scaleX(1.18) scaleY(0.75);
}

.capsule-body {
    overflow: hidden;
    border-radius: inherit;
    transform-origin: center top;
}

.capsule-body-morph-enter-active {
    transition: opacity 140ms var(--ease-out-crisp, cubic-bezier(0.16, 1, 0.3, 1)), transform 155ms var(--ease-out-crisp, cubic-bezier(0.16, 1, 0.3, 1));
}

.capsule-body-morph-leave-active {
    transition: opacity 95ms var(--ease-exit, cubic-bezier(0.32, 0, 0.67, 0)), transform 110ms var(--ease-exit, cubic-bezier(0.32, 0, 0.67, 0));
}

.capsule-body-morph-enter-from {
    opacity: 0;
    transform: translate3d(0, -3px, 0) scale(0.96);
}

.capsule-body-morph-leave-to {
    opacity: 0;
    transform: translate3d(0, -3px, 0) scale(0.96);
}

.island-phase-enter-active,
.island-phase-leave-active {
    position: absolute;
    inset: 0;
    transition: opacity 165ms var(--ease-out-crisp, cubic-bezier(0.16, 1, 0.3, 1)), transform 175ms var(--ease-out-crisp, cubic-bezier(0.16, 1, 0.3, 1));
}

.island-phase-enter-from {
    opacity: 0;
    transform: translate3d(0, 3px, 0);
}

.island-phase-leave-to {
    opacity: 0;
    transform: translate3d(0, -3px, 0);
}

.capsule-shell :deep(.dock-strip) {
    position: absolute;
    inset: 0;
}
.island-container {
    /* items-start justify-center to stick to top edge */
}

.island-stack {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
}

.peek-layer {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
}

.capsule-morph-stack {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
}

.capsule-top-row {
    position: relative;
    width: 100%;
    height: calc(35px * var(--island-scale, 1));
    flex-shrink: 0;
    cursor: pointer;
}

/* Stage 2: 磁吸文件口袋（本体内嵌，虚线行进 + 像素伙伴探头） */
.drop-pocket-surface {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: calc(14px * var(--island-scale, 1));
    width: 100%;
    height: 100%;
    padding: 0 calc(20px * var(--island-scale, 1));
    box-sizing: border-box;
    color: var(--v2-ink);
    font-family: var(--font-ui);
}

.drop-pocket-dash {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
}

.drop-pocket-dash rect {
    fill: none;
    stroke: var(--v2-accent);
    stroke-width: 1.6;
    stroke-dasharray: 6 5;
    stroke-linecap: round;
    opacity: 0.72;
    animation: pocket-dash-march 0.9s linear infinite;
}

@keyframes pocket-dash-march {
    from {
        stroke-dashoffset: 0;
    }
    to {
        stroke-dashoffset: -22;
    }
}

.drop-pocket-companion {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: calc(46px * var(--island-scale, 1));
    height: calc(46px * var(--island-scale, 1));
    border-radius: calc(12px * var(--island-scale, 1));
    background: var(--v2-accent-soft);
    border: 1px solid color-mix(in srgb, var(--v2-accent) 28%, var(--v2-line));
    flex-shrink: 0;
}

.drop-companion-sprite {
    width: calc(38px * var(--island-scale, 1));
    height: calc(38px * var(--island-scale, 1));
    object-fit: contain;
    image-rendering: pixelated;
    animation: pocket-pet-bob 0.8s cubic-bezier(0.22, 1.15, 0.36, 1) infinite alternate;
}

@keyframes pocket-pet-bob {
    from {
        transform: translate3d(0, 1px, 0) scale(1);
    }
    to {
        transform: translate3d(0, -3px, 0) scale(1.04);
    }
}

.drop-pocket-spark {
    position: absolute;
    top: -4px;
    right: -4px;
    color: var(--v2-accent);
    font-size: calc(12px * var(--island-scale, 1));
    line-height: 1;
    animation: pocket-spark-pulse 1.1s ease-in-out infinite;
}

@keyframes pocket-spark-pulse {
    0%, 100% {
        opacity: 0.55;
        transform: scale(0.86);
    }
    50% {
        opacity: 1;
        transform: scale(1.15);
    }
}

.drop-pocket-copy {
    display: flex;
    flex-direction: column;
    gap: calc(3px * var(--island-scale, 1));
    min-width: 0;
}

.drop-pocket-copy strong {
    font-size: calc(13px * var(--island-scale, 1));
    font-weight: 650;
    color: var(--v2-ink);
    letter-spacing: 0.01em;
}

.drop-pocket-copy span {
    font-size: calc(11px * var(--island-scale, 1));
    color: var(--v2-secondary);
}

/* Stage 4: 岛内 35px 单行轻量回执 */
.drop-settled-bar {
    display: flex;
    align-items: center;
    gap: calc(8px * var(--island-scale, 1));
    width: 100%;
    height: 100%;
    padding: 0 calc(14px * var(--island-scale, 1));
    box-sizing: border-box;
    cursor: pointer;
    color: var(--v2-ink);
    font-family: var(--font-ui);
}

.settled-check {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: calc(18px * var(--island-scale, 1));
    height: calc(18px * var(--island-scale, 1));
    border-radius: 999px;
    background: var(--v2-break);
    color: var(--v2-on-accent);
    font-size: calc(10.5px * var(--island-scale, 1));
    font-weight: 700;
    flex-shrink: 0;
}

.settled-text {
    flex: 1;
    min-width: 0;
    font-size: calc(12px * var(--island-scale, 1));
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.settled-action {
    font-size: calc(11px * var(--island-scale, 1));
    font-weight: 600;
    color: var(--v2-accent);
    white-space: nowrap;
    flex-shrink: 0;
}

/* Stage 3: 松手吸入弹性脉动 + 像素光波扩散 */
.is-drop-absorbing {
    will-change: transform;
    animation: island-drop-inhale 440ms cubic-bezier(0.22, 1.18, 0.34, 1) both;
}

@keyframes island-drop-inhale {
    0% {
        transform: scale(1, 1);
    }
    28% {
        transform: scale(0.92, 0.87);
    }
    64% {
        transform: scale(1.045, 1.035);
    }
    100% {
        transform: scale(1, 1);
    }
}

.drop-absorb-ripple {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 32px;
    height: 32px;
    margin-left: -16px;
    margin-top: -16px;
    border-radius: 999px;
    border: 2px solid var(--v2-accent);
    pointer-events: none;
    animation: drop-ripple-expand 420ms cubic-bezier(0.18, 0.9, 0.32, 1) forwards;
}

@keyframes drop-ripple-expand {
    0% {
        opacity: 0.78;
        transform: scale(0.6);
    }
    100% {
        opacity: 0;
        transform: scale(8.5);
    }
}

.pocket-swap-enter-active,
.pocket-swap-leave-active {
    position: absolute;
    inset: 0;
}

.pocket-swap-enter-active {
    transition: opacity 130ms var(--ease-out-crisp, cubic-bezier(0.16, 1, 0.3, 1)), transform 150ms var(--ease-out-crisp, cubic-bezier(0.16, 1, 0.3, 1));
}

.pocket-swap-leave-active {
    transition: opacity 75ms var(--ease-exit, cubic-bezier(0.32, 0, 0.67, 0));
    pointer-events: none;
}

.pocket-swap-enter-from {
    opacity: 0;
    transform: translate3d(0, -3px, 0) scale(0.98);
}

.pocket-swap-leave-to {
    opacity: 0;
}

.capsule-shell.is-hover-morph {
    border-color: color-mix(in srgb, var(--v2-accent) 28%, var(--panel-shell-border));
}

.capsule-shell.is-drag-approach {
    border-color: color-mix(in srgb, var(--v2-accent) 52%, var(--panel-shell-border));
    box-shadow:
        var(--island-shell-edge),
        0 0 0 2px color-mix(in srgb, var(--v2-accent) 22%, transparent);
}

.capsule-shell.is-drag-approach .capsule-top-row {
    margin: auto 0;
}

.capsule-shell.is-file-pocket {
    background:
        radial-gradient(ellipse at 50% 0%, var(--v2-glow), transparent 72%),
        var(--island-shell-bg, var(--v2-shell));
    border-color: color-mix(in srgb, var(--v2-accent) 62%, var(--panel-shell-border));
}

.capsule-shell.is-drop-settled {
    border-color: color-mix(in srgb, var(--v2-break) 52%, var(--panel-shell-border));
}

.capsule-motion {
    transform-origin: center top;
}

.capsule-motion.animating {
    will-change: transform;
}

.capsule-shell {
    /* V2：整体矿石玻璃壳，批判性阻尼紧致形变（175ms 无果冻回弹，跟手利落） */
    background: var(--panel-ambient-bg), var(--island-shell-bg, var(--v2-shell));
    border: 1px solid var(--panel-shell-border);
    box-shadow: var(--island-shell-edge);
    overflow: clip;
    transition:
        width var(--motion-morph-in, 175ms) var(--ease-out-crisp, cubic-bezier(0.16, 1, 0.3, 1)),
        height var(--motion-morph-in, 175ms) var(--ease-out-crisp, cubic-bezier(0.16, 1, 0.3, 1)),
        border-radius var(--motion-morph-in, 175ms) var(--ease-out-crisp, cubic-bezier(0.16, 1, 0.3, 1)),
        background 160ms ease,
        border-color 140ms ease;
    contain: layout style;
}

.capsule-shell.mode-media:not(.strip-mode),
.capsule-shell.has-unread:not(.strip-mode) {
    border-color: color-mix(in srgb, var(--v2-accent) 34%, var(--panel-shell-border));
}

.capsule-shell.mode-alert:not(.strip-mode) {
    border-color: color-mix(in srgb, var(--v2-alert) 44%, var(--panel-shell-border));
}

.capsule-shell::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: linear-gradient(
        106deg,
        transparent 30%,
        rgba(255, 255, 255, 0.24) 48%,
        transparent 66%
    );
    opacity: 0;
    transform: translate3d(-45%, 0, 0);
    pointer-events: none;
}

.capsule-shell.ring-focus:not(.strip-mode)::after,
.capsule-shell.ring-break:not(.strip-mode)::after {
    animation: capsule-liquid-glint 480ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

@keyframes capsule-liquid-glint {
    0% {
        opacity: 0;
        transform: translate3d(-45%, 0, 0);
    }
    40% {
        opacity: 0.72;
    }
    100% {
        opacity: 0;
        transform: translate3d(45%, 0, 0);
    }
}

.capsule-shell.strip-mode {
    /* 收回刘海：干脆利落收束（140ms 零拖尾） */
    transition:
        width var(--motion-morph-out, 140ms) var(--ease-exit, cubic-bezier(0.32, 0, 0.67, 0)),
        height var(--motion-morph-out, 140ms) var(--ease-exit, cubic-bezier(0.32, 0, 0.67, 0)),
        border-radius var(--motion-morph-out, 140ms) var(--ease-exit, cubic-bezier(0.32, 0, 0.67, 0)),
        background 160ms ease;
    background: var(--island-shell-bg, var(--v2-shell));
}

/* 浅色模式沿用同一主题壳；不再对图片/像素做反色 */
:root[data-color-mode="light"] .capsule-shell {
    background: var(--island-shell-bg, var(--v2-shell));
    box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.16),
        inset 0 -1px 0 var(--v2-shadow);
}

:root[data-color-mode="light"] .capsule-shell.strip-mode {
    background: var(--island-shell-bg, var(--v2-shell));
}

/* 电波条与进度轨道使用主题语义色 */
.capsule-shell :deep(.wave-bar) {
    background: var(--v2-accent);
}

.capsule-shell :deep(.ring-track) {
    stroke: var(--v2-line);
}

.capsule-shell :deep(.track) {
    background: var(--v2-line);
}

/* ring-focus/ring-break 不再加 box-shadow，避免胶囊四周出现浅色矩形光晕 */

.panel-launching {
    will-change: transform;
    animation: island-release 170ms var(--ease-out-crisp, cubic-bezier(0.16, 1, 0.3, 1)) both;
}

.panel-receiving {
    will-change: transform;
    animation: island-receive 140ms var(--ease-out-crisp, cubic-bezier(0.16, 1, 0.3, 1)) both;
}

@keyframes island-release {
    0% {
        transform: translate3d(0, 0, 0) scale(1, 1);
    }

    45% {
        transform: translate3d(0, 1.5px, 0) scale(0.985, 0.96);
    }

    100% {
        transform: translate3d(0, 0, 0) scale(1, 1);
    }
}

@keyframes island-receive {
    0% {
        transform: translate3d(0, 0, 0) scale(1, 1);
    }

    45% {
        transform: translate3d(0, -1px, 0) scale(0.985, 0.965);
    }

    100% {
        transform: translate3d(0, 0, 0) scale(1, 1);
    }
}

@media (prefers-reduced-motion: reduce) {
    .capsule-shell,
    .capsule-shell.strip-mode {
        transition-duration: 0.01ms !important;
    }

    .panel-launching,
    .panel-receiving {
        animation: none !important;
    }
}

.progress-ring {
    position: absolute;
    top: 0;
    left: 50%;
    transform: translateX(-50%);
    pointer-events: none;
}

.ring-track,
.ring-progress {
    fill: none;
    stroke-width: 3;
    vector-effect: non-scaling-stroke;
}

.ring-track {
    stroke: color-mix(in srgb, var(--v2-line) 55%, transparent);
    transition: stroke 420ms ease, opacity 320ms ease;
}

.ring-progress {
    stroke: var(--ring-color);
    stroke-dasharray: 1;
    stroke-dashoffset: calc(1 - var(--ring-progress));
    stroke-linecap: round;
    opacity: var(--ring-opacity);
    transition:
        stroke 0.42s ease,
        stroke-dashoffset 0.54s cubic-bezier(0.22, 1, 0.36, 1),
        opacity 0.34s ease;
}

.ring-progress.ring-pouring {
    animation: ring-pour-from-strip 500ms cubic-bezier(0.22, 1, 0.36, 1) both;
}

@keyframes ring-pour-from-strip {
    0% {
        stroke-dashoffset: 1;
        opacity: 0.25;
    }
    100% {
        stroke-dashoffset: calc(1 - var(--ring-progress));
        opacity: var(--ring-opacity);
    }
}
</style>
