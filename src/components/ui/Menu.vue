<script setup lang="ts">
/**
 * Menu shell matching Figma "Menu (Dropdown, Context, Combo)":
 *   bg #171718, 1px border #494a50, rounded-lg (8px), p-1, gap-1.
 * Use inside <PopoverContent> or render directly.
 *
 * `flush` drops the inter-row gap so rows sit edge-to-edge and the only vertical
 * spacing comes from dividers' own `my-1` (matches the right-click ContextMenu).
 */
defineProps<{ flush?: boolean }>()
</script>

<template>
  <div
    class="flex flex-col items-start overflow-hidden rounded-lg border border-border-default bg-base-background p-1 shadow-[0px_2px_12px_0px_rgba(0,0,0,0.6)]"
    :class="flush ? '' : 'gap-1'"
  >
    <slot />
  </div>
</template>
