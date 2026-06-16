<script setup lang="ts">
import { Layers } from 'lucide-vue-next'
// Group badge for a job cover — a layers/stack glyph + N, where N is how many
// assets the job groups together. (Was "+N", which wrongly implied "N MORE beyond
// this"; the stack icon reads as "a group of N" and pairs with the cover's
// stacked-card visual.) Styled to match the "PREV." badge so job groups read at
// the same hierarchy as preview assets. Clicking it opens the per-job drill-in.
//
// Rendered as a role="button" SPAN (not a <button>) because it nests inside the
// card's root <button> — same pattern as the card's other in-card actions.
// `onThumb` — when the badge sits ON the thumbnail (name + details hidden), it
// switches to a FILLED dark pill (no outline, white text) matching the duration
// pill, instead of the bordered card-row style.
defineProps<{ count: number; onThumb?: boolean }>()
defineEmits<{ open: [] }>()
</script>

<template>
  <span
    role="button"
    tabindex="0"
    class="inline-flex min-h-4 shrink-0 cursor-pointer items-center gap-0.5 rounded-full px-1.5 font-semibold leading-none tabular-nums transition-colors"
    :class="
      onThumb
        ? 'bg-black/70 text-[11px] text-white hover:bg-black/40'
        : 'border border-border-default text-[10px] text-base-foreground hover:bg-black/40'
    "
    :aria-label="`View all outputs — ${count} asset${count === 1 ? '' : 's'} in this group`"
    @click.stop="$emit('open')"
    @keydown.enter.stop.prevent="$emit('open')"
    @dblclick.stop
  >
    <Layers class="size-3 shrink-0" :stroke-width="2" />
    {{ count }}
  </span>
</template>
