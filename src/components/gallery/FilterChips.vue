<script setup lang="ts">
import { computed } from 'vue'
import { Search } from 'lucide-vue-next'
import FilterChip from './FilterChip.vue'
import { ghostButtonClass } from '@/components/ui/ghostButton'
import { colorLabelByName } from './labels'
import { filterByKey } from './filters'
import type { useGalleryFilters } from '@/composables/useGalleryFilters'

// The 'search' chip is a free-text search, not a FilterDef → its own icon.
const chipIcon = (key: string) => (key === 'search' ? Search : filterByKey(key).icon)

// Applied-filter chip bar (gallery tab + dock).
//   - gallery tab: inline "Clear filters" flowing after the chips.
//   - dock (Figma 1778-19686): chips wrap; a "Clear all" sits on its OWN row,
//     right-aligned, below them. → clearLabel="Clear all" clearAlign="end".
const props = withDefaults(
  defineProps<{
    filters: ReturnType<typeof useGalleryFilters>
    hideClear?: boolean
    clearLabel?: string
    clearAlign?: 'inline' | 'end'
  }>(),
  { hideClear: false, clearLabel: 'Clear filters', clearAlign: 'inline' },
)
const f = props.filters

// Tag chips render first, then the other filter chips. (The all/any match control
// moved to the "Future options" menu in the top bar.)
const tagChips = computed(() => f.appliedFilterChips.value.filter((c) => c.key === 'tag'))
const otherChips = computed(() => f.appliedFilterChips.value.filter((c) => c.key !== 'tag'))
// Divider between the tag chips and the other filter chips, when both are present.
const showDivider = computed(() => tagChips.value.length > 0 && otherChips.value.length > 0)
</script>

<template>
  <div v-if="f.appliedFilterChips.value.length" class="flex flex-col gap-1.5">
    <div class="flex flex-wrap items-center gap-2">
      <!-- Tag chips. -->
      <FilterChip
        v-for="chip in tagChips"
        :key="`tag:${chip.value}`"
        :label="chip.label"
        :icon="chipIcon(chip.key)"
        @remove="f.removeChip(chip)"
      />

      <!-- Divider: tags on the left, other filters on the right. -->
      <div v-if="showDivider" class="mx-0.5 h-5 w-px shrink-0 bg-border-default" aria-hidden="true" />

      <!-- Everything else (media type, model/lora/workflow, Favorited, Previews). -->
      <FilterChip
        v-for="chip in otherChips"
        :key="`${chip.key}:${chip.value}`"
        :label="chip.label"
        :icon="chip.key === 'label' ? undefined : chipIcon(chip.key)"
        :dot="chip.key === 'label' ? (colorLabelByName(chip.value)?.dot ?? '') : undefined"
        @remove="f.removeChip(chip)"
      />

      <button
        v-if="!hideClear && clearAlign === 'inline'"
        type="button"
        :class="ghostButtonClass"
        @click="f.clearAllFilters"
      >
        {{ clearLabel }}
      </button>
    </div>

    <!-- Own-row, right-aligned (dock). -->
    <button
      v-if="!hideClear && clearAlign === 'end'"
      type="button"
      :class="[ghostButtonClass, 'self-end']"
      @click="f.clearAllFilters"
    >
      {{ clearLabel }}
    </button>
  </div>
</template>
