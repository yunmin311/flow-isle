<script setup lang="ts">
export type PixelIconName =
  | 'gear'
  | 'trash'
  | 'search'
  | 'calendar'
  | 'repeat'
  | 'folder'
  | 'chevron-down'
  | 'plus'
  | 'cube'
  | 'prev'
  | 'next'
  | 'play'
  | 'pause'
  | 'loading'
  | 'volume'
  | 'mute'
  | 'edit'
  | 'close'
  | 'code'
  | 'wave'
  | 'drone'
  | 'planet'
  | 'star'
  | 'pill'
  | 'coffee'
  | 'note'
  | 'terminal'
  | 'link'

withDefaults(defineProps<{ name: PixelIconName; size?: number }>(), {
  size: 16,
})
</script>

<template>
  <svg
    class="px-icon"
    :width="size"
    :height="size"
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    stroke-width="1.65"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <!-- Gear -->
    <template v-if="name === 'gear'">
      <circle cx="10" cy="10" r="3" fill="currentColor" fill-opacity="0.12" />
      <path d="M10 2.75v2M10 15.25v2M2.75 10h2M15.25 10h2M4.88 4.88l1.4 1.4M13.72 13.72l1.4 1.4M15.12 4.88l-1.4 1.4M6.28 13.72l-1.4 1.4" />
    </template>

    <!-- Trash -->
    <template v-else-if="name === 'trash'">
      <path d="M5.5 5.5h9v10a1.5 1.5 0 0 1-1.5 1.5H7a1.5 1.5 0 0 1-1.5-1.5v-10z" fill="currentColor" fill-opacity="0.1" stroke="none" />
      <path d="M3.5 5.5h13M7.5 5.5V3.5h5v2M5.5 5.5v10a1.5 1.5 0 0 0 1.5 1.5h6a1.5 1.5 0 0 0 1.5-1.5v-10M8.5 9v4.5M11.5 9v4.5" />
    </template>

    <!-- Search -->
    <template v-else-if="name === 'search'">
      <circle cx="8.75" cy="8.75" r="5" fill="currentColor" fill-opacity="0.1" />
      <path d="M12.5 12.5L16.75 16.75" />
    </template>

    <!-- Calendar -->
    <template v-else-if="name === 'calendar'">
      <rect x="3" y="4.25" width="14" height="12.5" rx="2" fill="currentColor" fill-opacity="0.1" />
      <path d="M6.75 2.5v3M13.25 2.5v3M3 8.25h14" />
      <circle cx="7.25" cy="12.25" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="12.75" cy="12.25" r="0.9" fill="currentColor" stroke="none" />
    </template>

    <!-- Repeat -->
    <template v-else-if="name === 'repeat'">
      <path d="M3.25 9.25V6.75a2 2 0 0 1 2-2h10.5M13.25 2.5l2.5 2.25-2.5 2.25" />
      <path d="M16.75 10.75v2.5a2 2 0 0 1-2 2H4.25M6.75 17.5l-2.5-2.25 2.5-2.25" />
    </template>

    <!-- Folder -->
    <template v-else-if="name === 'folder'">
      <path d="M3 5.25A1.75 1.75 0 0 1 4.75 3.5h3.5l1.75 2h5.25A1.75 1.75 0 0 1 17 7.25v7.5a1.75 1.75 0 0 1-1.75 1.75H4.75A1.75 1.75 0 0 1 3 14.75v-9.5z" fill="currentColor" fill-opacity="0.12" />
    </template>

    <!-- Chevron Down -->
    <template v-else-if="name === 'chevron-down'">
      <path d="M5.25 7.75L10 12.5l4.75-4.75" />
    </template>

    <!-- Plus -->
    <template v-else-if="name === 'plus'">
      <path d="M10 4v12M4 10h12" />
    </template>

    <!-- Cube (2.5D Isometric Voxel tab) -->
    <template v-else-if="name === 'cube'">
      <path d="M10 3.25l5.75 3.25-5.75 3.25L4.25 6.5 10 3.25z" fill="currentColor" fill-opacity="0.14" stroke="none" />
      <path d="M10 3.25l5.75 3.25v7L10 16.75l-5.75-3.25v-7L10 3.25z" />
      <path d="M4.25 6.5L10 9.75l5.75-3.25M10 9.75v7" />
    </template>

    <!-- Prev Track -->
    <template v-else-if="name === 'prev'">
      <path d="M5.5 5v10" />
      <path d="M15 5.5L8.25 10 15 14.5z" fill="currentColor" fill-opacity="0.14" />
    </template>

    <!-- Next Track -->
    <template v-else-if="name === 'next'">
      <path d="M5 5.5L11.75 10 5 14.5z" fill="currentColor" fill-opacity="0.14" />
      <path d="M14.5 5v10" />
    </template>

    <!-- Play -->
    <template v-else-if="name === 'play'">
      <path d="M6.5 4.5L16 10l-9.5 5.5z" fill="currentColor" fill-opacity="0.14" />
    </template>

    <!-- Pause -->
    <template v-else-if="name === 'pause'">
      <rect x="5.5" y="4.5" width="4.25" height="11" rx="1.25" fill="currentColor" fill-opacity="0.14" />
      <rect x="10.25" y="4.5" width="4.25" height="11" rx="1.25" fill="currentColor" fill-opacity="0.14" />
      <path d="M7.6 5.5v9M12.4 5.5v9" />
    </template>

    <!-- Loading -->
    <template v-else-if="name === 'loading'">
      <circle cx="5" cy="10" r="1.6" fill="currentColor" fill-opacity="0.3" stroke="none" />
      <circle cx="10" cy="10" r="1.6" fill="currentColor" fill-opacity="0.6" stroke="none" />
      <circle cx="15" cy="10" r="1.6" fill="currentColor" stroke="none" />
    </template>

    <!-- Volume -->
    <template v-else-if="name === 'volume'">
      <path d="M3.5 7.5h2.75L10 4.5v11l-3.75-3H3.5z" fill="currentColor" fill-opacity="0.14" />
      <path d="M13 7.75a2.75 2.75 0 0 1 0 4.5M15.25 5.5a6.25 6.25 0 0 1 0 9" />
    </template>

    <!-- Mute -->
    <template v-else-if="name === 'mute'">
      <path d="M3.5 7.5h2.75L10 4.5v11l-3.75-3H3.5z" fill="currentColor" fill-opacity="0.14" />
      <path d="M13.25 7.75l4 4.5M17.25 7.75l-4 4.5" />
    </template>

    <!-- Edit (pencil) -->
    <template v-else-if="name === 'edit'">
      <path d="M14.25 4.25a1.6 1.6 0 0 1 2.5 2L7.25 15.75 3.5 16.5l.75-3.75z" fill="currentColor" fill-opacity="0.1" />
      <path d="M12.5 6l2.5 2" />
    </template>

    <!-- Close -->
    <template v-else-if="name === 'close'">
      <path d="M6 6l8 8M14 6l-8 8" />
    </template>

    <!-- Code -->
    <template v-else-if="name === 'code'">
      <path d="M6.75 5.5L2.75 10l4 4.5M13.25 5.5l4 4.5-4 4.5M11.25 4.75l-2.5 10.5" />
    </template>

    <!-- Wave (equalizer bars) -->
    <template v-else-if="name === 'wave'">
      <path d="M4 11.75v4.5M8.25 7.5v8.75M12.25 3.75v12.5M16.25 9.25v7" />
    </template>

    <!-- Drone (signal rings) -->
    <template v-else-if="name === 'drone'">
      <circle cx="10" cy="10" r="1.75" fill="currentColor" stroke="none" />
      <circle cx="10" cy="10" r="4.75" opacity="0.75" />
      <circle cx="10" cy="10" r="8" opacity="0.4" />
    </template>

    <!-- Planet -->
    <template v-else-if="name === 'planet'">
      <circle cx="10" cy="10" r="4.5" fill="currentColor" fill-opacity="0.12" />
      <ellipse cx="10" cy="10" rx="8.25" ry="2.6" transform="rotate(-22 10 10)" opacity="0.75" />
    </template>

    <!-- Star (four-point) -->
    <template v-else-if="name === 'star'">
      <path d="M10 2.5l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5-5.5-2 5.5-2z" fill="currentColor" fill-opacity="0.14" />
    </template>

    <!-- Pill -->
    <template v-else-if="name === 'pill'">
      <rect x="2.8" y="6.25" width="14.4" height="7.5" rx="3.75" fill="currentColor" fill-opacity="0.12" />
      <path d="M10 6.25v7.5" />
    </template>

    <!-- Coffee -->
    <template v-else-if="name === 'coffee'">
      <path d="M3.75 6.9h9.4v5.9a2.5 2.5 0 0 1-2.5 2.5H6.25a2.5 2.5 0 0 1-2.5-2.5z" fill="currentColor" fill-opacity="0.12" />
      <path d="M13.15 8.45h2.2a1.9 1.9 0 0 1 0 3.8h-2.2M6.5 3.5v1.25M10.25 3.5v1.25" />
    </template>

    <!-- Note (music) -->
    <template v-else-if="name === 'note'">
      <path d="M7.5 14.7V5l8.75-1.55v9.4" />
      <circle cx="5.9" cy="14.7" r="1.9" fill="currentColor" fill-opacity="0.14" />
      <circle cx="14.65" cy="12.85" r="1.9" fill="currentColor" fill-opacity="0.14" />
    </template>

    <!-- Terminal -->
    <template v-else-if="name === 'terminal'">
      <rect x="2.5" y="3.75" width="15" height="11" rx="1.25" fill="currentColor" fill-opacity="0.1" />
      <path d="M5.6 7.5L8.1 9.4l-2.5 1.85M10.25 11.25H14M6.9 16.75h6.25" />
    </template>

    <!-- Link -->
    <template v-else-if="name === 'link'">
      <path d="M8.5 13.1H6a3.1 3.1 0 0 1 0-6.2h2.5M11.5 6.9H14a3.1 3.1 0 0 1 0 6.2h-2.5M7.25 10h5.5" />
    </template>
  </svg>
</template>

<style scoped>
.px-icon {
  display: inline-block;
  vertical-align: middle;
  flex-shrink: 0;
}
</style>
