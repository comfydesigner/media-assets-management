<script setup lang="ts">
import { ref } from 'vue'
import { ChevronDown, ChevronRight, Check, Layers } from 'lucide-vue-next'
import { PopoverRoot, PopoverAnchor, PopoverPortal, PopoverContent } from 'reka-ui'
import Menu from '@/components/ui/Menu.vue'

// Project switcher. Trigger shapes share one popover list:
//   - 'pill' (sidebar): a full-width row with the Layers icon + name.
//   - 'breadcrumb' (dock): a compact "<rootCrumb> › <project ⌄>" title.
//   - 'crumb' (gallery header): JUST the "<project ⌄>" dropdown trigger, so the
//     header can compose its own breadcrumb around it ("Project ⌄ › All").
// "All projects" is the default (shows everything); selecting scopes the gallery.
const props = withDefaults(
  defineProps<{
    projects: { name: string; count: number }[]
    selected: string
    variant?: 'pill' | 'breadcrumb' | 'crumb'
    /** Breadcrumb root label (plain, non-clickable). */
    rootCrumb?: string
  }>(),
  { variant: 'pill', rootCrumb: 'Media Assets' },
)
const emit = defineEmits<{ select: [name: string] }>()

const open = ref(false)
// Controlled open via the button's own @click + a PopoverAnchor for positioning
// (same pattern as TagMenu — a chained PopoverTrigger would swallow the click).
const triggerRef = ref<HTMLElement | null>(null)
function select(name: string) {
  emit('select', name)
  open.value = false
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <!-- PILL trigger (sidebar / tab view) -->
    <button
      v-if="variant === 'pill'"
      ref="triggerRef"
      type="button"
      class="flex h-10 w-full items-center gap-2 rounded-lg px-4 text-left transition-colors hover:bg-button-hovered focus:outline-none"
      :class="open ? 'bg-button-hovered' : ''"
      :aria-expanded="open"
      aria-label="Select project"
      @click="open = !open"
    >
      <Layers class="size-4 shrink-0 text-base-foreground" :stroke-width="1.5" />
      <span class="min-w-0 flex-1 truncate text-sm leading-normal text-base-foreground">
        {{ selected }}
      </span>
      <ChevronDown class="size-4 shrink-0 text-muted-foreground" :stroke-width="1.5" />
    </button>

    <!-- BREADCRUMB trigger (dock title): "Media Assets › Project ⌄". The root
         crumb is a plain (non-clickable) label — only the project name drills. -->
    <div v-else-if="variant === 'breadcrumb'" class="flex min-w-0 flex-1 items-center gap-0.5 text-sm">
      <span class="shrink-0 px-1 py-0.5 font-medium text-muted-foreground">
        {{ rootCrumb }}
      </span>
      <ChevronRight class="size-3.5 shrink-0 text-muted-foreground" :stroke-width="1.5" />
      <button
        ref="triggerRef"
        type="button"
        class="flex min-w-0 items-center gap-1 rounded px-1 py-0.5 transition-colors hover:bg-button-hovered focus:outline-none"
        :class="open ? 'bg-button-hovered' : ''"
        :aria-expanded="open"
        aria-label="Select project"
        @click="open = !open"
      >
        <span class="min-w-0 truncate font-medium text-base-foreground">{{ selected }}</span>
        <ChevronDown class="size-3.5 shrink-0 text-muted-foreground" :stroke-width="1.5" />
      </button>
    </div>

    <!-- CRUMB trigger (gallery header): just the "Project ⌄" dropdown — the header
         wraps it in its own breadcrumb ("Project ⌄ › All"). -->
    <button
      v-else
      ref="triggerRef"
      type="button"
      class="flex min-w-0 shrink-0 items-center gap-1 rounded px-1.5 py-1 text-base transition-colors hover:bg-button-hovered focus:outline-none"
      :class="open ? 'bg-button-hovered' : ''"
      :aria-expanded="open"
      aria-label="Select project"
      @click="open = !open"
    >
      <span class="min-w-0 truncate font-medium leading-normal text-base-foreground">{{ selected }}</span>
      <ChevronDown class="size-4 shrink-0 text-muted-foreground" :stroke-width="1.5" />
    </button>

    <PopoverAnchor :reference="triggerRef || undefined" class="hidden" />
    <PopoverPortal>
      <PopoverContent
        align="start"
        :side-offset="4"
        class="z-50 outline-none"
        :class="variant === 'pill' ? 'w-[var(--reka-popper-anchor-width)]' : 'w-60'"
      >
        <Menu>
          <button
            v-for="p in projects"
            :key="p.name"
            type="button"
            class="flex h-8 w-full shrink-0 items-center gap-2 rounded-sm p-2 text-left transition-colors hover:bg-secondary-background focus:outline-none"
            @click="select(p.name)"
          >
            <span class="min-w-0 flex-1 truncate text-sm leading-normal text-base-foreground">
              {{ p.name }}
            </span>
            <span class="shrink-0 text-sm leading-normal text-muted-foreground">{{ p.count }}</span>
            <span class="flex size-4 shrink-0 items-center justify-center">
              <Check
                v-if="p.name === selected"
                class="size-4 text-base-foreground"
                :stroke-width="1.5"
              />
            </span>
          </button>
        </Menu>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
