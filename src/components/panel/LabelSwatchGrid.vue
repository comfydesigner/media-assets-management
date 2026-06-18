<script setup lang="ts">
// Compact swatch palette for picking a label color (add label / recolor). The
// currently-selected color gets a ring. Emits the chosen hex.
import { LABEL_SWATCHES } from '@/components/gallery/labels'

defineProps<{ current?: string }>()
defineEmits<{ select: [dot: string] }>()
</script>

<template>
  <div class="grid grid-cols-6 gap-1.5 p-2">
    <button
      v-for="dot in LABEL_SWATCHES"
      :key="dot"
      type="button"
      class="flex size-7 cursor-pointer items-center justify-center rounded-full transition-transform hover:scale-110 focus:outline-none"
      :aria-label="`Color ${dot}`"
      @click="$emit('select', dot)"
    >
      <span
        class="size-5 rounded-full"
        :class="current === dot ? 'ring-2 ring-white ring-offset-2 ring-offset-base-background' : ''"
        :style="{ backgroundColor: dot }"
      />
    </button>
  </div>
</template>
