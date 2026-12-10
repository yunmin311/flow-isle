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
  </svg>
</template>

<style scoped>
.px-icon {
  display: inline-block;
  vertical-align: middle;
  flex-shrink: 0;
}
</style>
