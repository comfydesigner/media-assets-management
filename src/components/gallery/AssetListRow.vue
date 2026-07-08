<script setup lang="ts">
import { computed } from 'vue'
import { Check, Ellipsis, Star } from 'lucide-vue-next'
import { placeholderBg } from './placeholder'
import { mockDate } from './assetMeta'
import IconTooltip from '@/components/ui/IconTooltip.vue'
import PreviewBadge from './PreviewBadge.vue'
import GroupBadge from './GroupBadge.vue'
import { authorName, avatarColor, avatarLetter } from './ownerAvatar'
import { useExperiments } from '@/composables/useExperiments'

const experiments = useExperiments()

// Compact list-view row for the dock (Figma 2448-54316): square thumbnail + a
// truncating filename + "format · dimensions" meta, with the actions on the RIGHT
// (the row has the width for them). Hover fills the row + reveals the More /
// Favorite buttons; SELECTED adds a white check pill on the right + a white ring
// (same selection language as the grid cards). Mirrors AssetCard's interaction
// contract so the shared selection composable (marquee / drag-out / context menu)
// works unchanged — the root is a `button[aria-pressed]`.
const props = withDefaults(
  defineProps<{
    name?: string
    format?: string
    dimensions?: string
    selected?: boolean
    favorite?: boolean
    preview?: boolean
    /** Publish status — 'draft' = my unpublished asset → show the DRAFT badge. */
    status?: 'draft' | 'published'
    /** Creator — 'Others' shows the owner avatar; 'Me' (mine) shows none. */
    createdBy?: string
    /** Job-group cover: number of ADDITIONAL outputs behind it (0 = not a group).
     *  Drives the stacked-thumbnail edge + the clickable "+N" badge. */
    groupCount?: number
    /** Color-label swatch (CSS color) for the display-only chip beside the name.
     *  Undefined → no label → no chip. Read-out only. */
    colorDot?: string
    /** Color-label NAME, shown beside the dot (accessibility — not color alone). */
    colorName?: string
    /** Whether to show the label chip (Views menu → "Show labels"). */
    showLabels?: boolean
  }>(),
  {
    name: 'image00',
    format: 'PNG',
    dimensions: '512×512',
    selected: false,
    favorite: false,
    preview: false,
    status: 'published',
    createdBy: 'Me',
    groupCount: 0,
    showLabels: true,
  },
)
defineEmits<{
  select: [e: MouseEvent]
  'toggle-favorite': []
  menu: [rect: DOMRect]
  inspect: []
  'open-group': []
}>()

const placeholderStyle = computed(() => placeholderBg(props.name))
// Published → round owner-initial avatar (mock); drafts → DRAFT badge.
const ownerLetter = computed(() => avatarLetter(props.name))
const ownerColor = computed(() => avatarColor(props.name))
const ownerName = computed(() => authorName(props.name))
// Progressive-column metadata (wide list view) — date derived deterministically
// from the name, same as the details panel.
const created = computed(() => mockDate(props.name).date)
</script>

<template>
  <button
    type="button"
    :aria-pressed="selected"
    :data-name="name"
    class="group/row @container relative flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-azure-600"
    :class="
      selected
        ? 'bg-secondary-background ring-1 ring-inset ring-base-foreground'
        : 'hover:bg-secondary-background'
    "
    @click="$emit('select', $event)"
    @dblclick="$emit('inspect')"
  >
    <!-- Thumbnail (40×40) with the selected check pill in its top-right corner.
         Job-group cover: a card edge peeks bottom-right and the front thumb shrinks
         4px (stays top-left), same trick as the grid cards. -->
    <div data-thumb class="relative size-10 shrink-0">
      <div
        v-if="groupCount > 0"
        class="absolute bottom-0 right-0 size-9 rounded-md border border-border-default bg-secondary-background"
      />
      <div
        class="absolute overflow-hidden rounded-md"
        :class="groupCount > 0 ? 'left-0 top-0 size-9' : 'inset-0'"
        :style="placeholderStyle"
      />
      <span
        v-if="selected"
        class="absolute right-1 top-1 flex size-5 items-center justify-center rounded-full bg-white shadow-[1px_1px_3px_rgba(0,0,0,0.35)]"
        aria-label="Selected"
      >
        <Check class="size-3 text-black" :stroke-width="2.5" />
      </span>
      <!-- Author avatar (created by someone else): bottom-left of the thumbnail —
           reads as ownership, distinct from the Private badge. Persistent +
           hoverable; the tooltip names the creator. (Row hover only affects the
           right-side actions, so the thumbnail corner is free.) -->
      <IconTooltip v-if="!preview && createdBy === 'Others'" :label="`Created by ${ownerName}`" side="top">
        <span
          class="absolute bottom-0.5 left-0.5 flex size-4 items-center justify-center rounded-full text-[9px] font-semibold leading-none ring-1 ring-black/25"
          :class="experiments.coloredCreatorBadges ? 'text-white' : 'bg-base-background text-base-foreground'"
          :style="experiments.coloredCreatorBadges ? { backgroundColor: ownerColor } : undefined"
        >
          {{ ownerLetter }}
        </span>
      </IconTooltip>
    </div>

    <!-- Name (+ badges) — flex-1. Compact: format·dimensions sits UNDER the name.
         Wide (≥ threshold): that meta moves into dedicated columns (below), and the
         under-name line is hidden. PREV./"+N" badges stay on the name line so the
         columns to the right line up across rows. -->
    <div class="flex min-w-0 flex-1 flex-col gap-0.5">
      <div class="flex min-w-0 items-center gap-1.5">
        <span class="truncate text-sm leading-tight text-base-foreground">{{ name }}</span>
        <!-- Color-label chip (display-only): dot + name, so the label is legible
             without relying on color alone. -->
        <span
          v-if="showLabels && colorDot"
          class="inline-flex shrink-0 items-center gap-1 rounded-full bg-secondary-background py-0.5 pl-1 pr-1.5"
        >
          <span class="size-2 shrink-0 rounded-full" :style="{ backgroundColor: colorDot }" />
          <span class="text-[11px] font-medium leading-none text-muted-foreground">{{ colorName }}</span>
        </span>
        <PreviewBadge v-if="preview" class="shrink-0" />
        <span
          v-if="status === 'draft'"
          class="inline-flex min-h-4 shrink-0 items-center rounded-full border border-border-default px-1.5 text-[10px] font-semibold uppercase leading-none tracking-wide text-base-foreground"
          title="Only visible to you"
        >
          Private
        </span>
        <IconTooltip v-if="groupCount > 0" label="View all outputs">
          <GroupBadge :count="groupCount" @open="$emit('open-group')" />
        </IconTooltip>
      </div>
      <span class="truncate text-xs leading-tight text-muted-foreground @min-[500px]:hidden">
        {{ format }} {{ dimensions }}
      </span>
    </div>

    <!-- Progressive columns — appear as the dock widens (container-query threshold;
         column headers/sorting are a later pass). Order: Type · Dimensions · Date. -->
    <span class="hidden w-12 shrink-0 truncate text-xs text-muted-foreground @min-[500px]:block">
      {{ format }}
    </span>
    <span class="hidden w-24 shrink-0 truncate text-xs tabular-nums text-muted-foreground @min-[500px]:block">
      {{ dimensions || '—' }}
    </span>
    <span class="hidden w-28 shrink-0 truncate text-xs text-muted-foreground @min-[500px]:block">
      {{ created }}
    </span>

    <!-- Right actions: More (hover) · Favorite (gold when favorited, else
         revealed on hover). The selected check lives on the thumbnail. -->
    <div class="flex shrink-0 items-center gap-1 pl-1">
      <IconTooltip label="More actions">
        <span
          data-asset-menu-trigger
          class="flex size-8 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-colors hover:bg-button-hovered hover:text-base-foreground group-hover/row:opacity-100"
          role="button"
          aria-label="More"
          @click.stop="$emit('menu', ($event.currentTarget as HTMLElement).getBoundingClientRect())"
          @dblclick.stop
        >
          <Ellipsis class="size-4" :stroke-width="1.5" />
        </span>
      </IconTooltip>

      <IconTooltip v-if="experiments.favorites" :label="favorite ? 'Remove from favorites' : 'Add to favorites'">
        <span
          class="flex size-8 items-center justify-center rounded-md transition-colors hover:bg-button-hovered"
          :class="
            favorite
              ? 'text-yellow-400'
              : 'text-muted-foreground opacity-0 hover:text-base-foreground group-hover/row:opacity-100'
          "
          role="button"
          :aria-label="favorite ? 'Unfavorite' : 'Favorite'"
          @click.stop="$emit('toggle-favorite')"
          @dblclick.stop
        >
          <Star class="size-4" :fill="favorite ? 'currentColor' : 'none'" :stroke-width="1.5" />
        </span>
      </IconTooltip>
    </div>
  </button>
</template>
