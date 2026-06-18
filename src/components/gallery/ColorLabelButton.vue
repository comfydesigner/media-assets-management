<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Blend, Check, ChevronDown } from 'lucide-vue-next'
import IconTooltip from '@/components/ui/IconTooltip.vue'
import { COLOR_LABELS } from './labels'
import type { useGalleryFilters } from '@/composables/useGalleryFilters'

// Shared color-label control — one button that opens a COMPACT popover (No label +
// the 5 colors), deliberately small (closed set, no search/create, unlike the tag
// menu). Used on every surface; only the TRIGGER shape changes:
//   - 'swatch' (toolbar / dock popover): an icon button — a filled color dot when
//     the selection shares one, else a palette icon. `triggerClass` matches siblings.
//   - 'pill' (details panel): a full-width pill showing the color dot + name (or
//     "No label") + chevron, matching the panel's Tags box.
// `placement` flips the popover above ('top') or below ('bottom') the trigger.
const props = withDefaults(
  defineProps<{
    filters: ReturnType<typeof useGalleryFilters>
    variant?: 'swatch' | 'pill' | 'chip'
    placement?: 'top' | 'bottom'
    /** Trigger button classes (swatch variant) — match the host's sibling buttons. */
    triggerClass?: string
  }>(),
  { variant: 'swatch', placement: 'top', triggerClass: '' },
)
const f = props.filters

// Above the trigger (toolbar, anchored bottom-right) or below it (panel pill).
const popoverPos = computed(() =>
  props.placement === 'bottom' ? 'top-full left-0 mt-1' : 'bottom-full right-0 mb-6',
)

const open = ref(false)
// Mirrors the sidebar's label order (custom / alpha / color).
const colorRows = computed(() => [
  { id: null as string | null, name: 'No label', dot: '' },
  ...f.displayedLabels.value,
])
// The single color shared by EVERY selected asset (drives the button swatch).
const sharedColor = computed(() => COLOR_LABELS.find((c) => f.colorSelectionState(c.id) === 'all'))
// Mixed: no single shared color, but at least one selected asset IS labeled — i.e.
// the selection's labels differ (or some labeled, some not). Distinct from a clean
// "No label" (every selected asset unlabeled), mirroring the Tags section's
// "No tags shared across all selected assets" message.
const isMixed = computed(
  () => !sharedColor.value && COLOR_LABELS.some((c) => f.colorSelectionState(c.id) !== 'none'),
)
// Trigger text: the shared color's name · "Multiple labels" (mixed) · "No label".
const displayName = computed(() =>
  sharedColor.value ? sharedColor.value.name : isMixed.value ? 'Multiple labels' : 'No label',
)
const isApplied = (id: string | null) => f.colorSelectionState(id) === 'all'
function pick(id: string | null) {
  f.setColorForSelection(id)
  open.value = false
}

// Keyboard nav (consistency with the menu submenus, even though most users will
// mouse here). The CURRENT label is pre-highlighted on open; ↑/↓ move, Enter
// applies, Esc closes. Hover keeps the highlight in sync with the pointer.
const active = ref(0)
function syncActiveToCurrent() {
  const id = sharedColor.value?.id ?? null
  active.value = Math.max(0, colorRows.value.findIndex((c) => c.id === id))
}
function onKey(e: KeyboardEvent) {
  if (!open.value) return
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    e.stopPropagation()
    active.value = (active.value + 1) % colorRows.value.length
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    e.stopPropagation()
    active.value = (active.value - 1 + colorRows.value.length) % colorRows.value.length
  } else if (e.key === 'Enter') {
    e.preventDefault()
    e.stopPropagation()
    pick(colorRows.value[active.value]!.id)
  } else if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    open.value = false
  }
}

const rootRef = ref<HTMLElement | null>(null)
function onOutside(e: PointerEvent) {
  if (rootRef.value && !rootRef.value.contains(e.target as Node)) open.value = false
}
watch(open, (v) => {
  if (v) {
    syncActiveToCurrent()
    window.addEventListener('pointerdown', onOutside, true)
    window.addEventListener('keydown', onKey, true)
  } else {
    window.removeEventListener('pointerdown', onOutside, true)
    window.removeEventListener('keydown', onKey, true)
  }
})
onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', onOutside, true)
  window.removeEventListener('keydown', onKey, true)
})
</script>

<template>
  <div ref="rootRef" class="relative" :class="variant === 'pill' ? 'w-full' : ''">
    <!-- SWATCH trigger (toolbar / dock popover) -->
    <IconTooltip v-if="variant === 'swatch'" label="Label">
      <button
        type="button"
        :class="triggerClass"
        aria-label="Label"
        :aria-expanded="open"
        @click="open = !open"
      >
        <span
          v-if="sharedColor"
          class="size-4 rounded-full"
          :style="{ backgroundColor: sharedColor.dot }"
        />
        <Blend v-else class="size-4" :stroke-width="1.5" />
      </button>
    </IconTooltip>

    <!-- CHIP trigger (dock popover) — compact, matching that popover's tag chips. -->
    <button
      v-else-if="variant === 'chip'"
      type="button"
      class="flex h-6 w-fit items-center gap-1.5 rounded-full bg-tertiary-background px-2.5 text-sm leading-none transition-colors hover:bg-button-hovered focus:outline-none"
      aria-label="Label"
      :aria-expanded="open"
      @click="open = !open"
    >
      <span
        v-if="sharedColor"
        class="size-3 shrink-0 rounded-full"
        :style="{ backgroundColor: sharedColor.dot }"
      />
      <Blend v-else-if="isMixed" class="size-3 shrink-0 text-muted-foreground" :stroke-width="1.5" />
      <span v-else class="size-3 shrink-0 rounded-full border border-border-default" />
      <span :class="sharedColor ? 'text-base-foreground' : 'text-muted-foreground'">
        {{ displayName }}
      </span>
      <ChevronDown class="size-3.5 shrink-0 text-muted-foreground" :stroke-width="1.5" />
    </button>

    <!-- PILL trigger (details panel) — matches the Tags box treatment. -->
    <button
      v-else
      type="button"
      class="flex h-10 w-full items-center gap-2 rounded-lg bg-secondary-background px-3 text-left transition-colors hover:bg-button-hovered focus:outline-none"
      aria-label="Label"
      :aria-expanded="open"
      @click="open = !open"
    >
      <span
        v-if="sharedColor"
        class="size-3.5 shrink-0 rounded-full"
        :style="{ backgroundColor: sharedColor.dot }"
      />
      <Blend v-else-if="isMixed" class="size-3.5 shrink-0 text-muted-foreground" :stroke-width="1.5" />
      <span v-else class="size-3.5 shrink-0 rounded-full border border-border-default" />
      <span
        class="min-w-0 flex-1 truncate text-sm leading-normal"
        :class="sharedColor ? 'text-base-foreground' : 'text-muted-foreground'"
      >
        {{ displayName }}
      </span>
      <ChevronDown class="size-4 shrink-0 text-muted-foreground" :stroke-width="1.5" />
    </button>

    <!-- Compact popover (No label + 5 colors). Normal (non-inverted) menu surface. -->
    <div
      v-if="open"
      class="absolute z-50 flex w-48 flex-col gap-0.5 rounded-lg border border-border-default bg-base-background p-1 text-base-foreground shadow-[0px_2px_12px_0px_rgba(0,0,0,0.6)]"
      :class="popoverPos"
    >
      <button
        v-for="(c, i) in colorRows"
        :key="c.id ?? 'none'"
        type="button"
        class="flex h-8 w-full shrink-0 items-center gap-2 rounded-sm px-2 text-left transition-colors focus:outline-none"
        :class="i === active ? 'bg-secondary-background' : ''"
        @mousemove="active = i"
        @click="pick(c.id)"
      >
        <span v-if="c.dot" class="size-3.5 shrink-0 rounded-full" :style="{ backgroundColor: c.dot }" />
        <span v-else class="size-3.5 shrink-0 rounded-full border border-border-default" />
        <span class="min-w-0 flex-1 truncate text-sm leading-normal">{{ c.name }}</span>
        <Check v-if="isApplied(c.id)" class="size-4 shrink-0 text-base-foreground" :stroke-width="1.5" />
      </button>
    </div>
  </div>
</template>
