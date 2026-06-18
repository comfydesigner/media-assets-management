<script setup lang="ts">
import { Plus, Settings2 } from 'lucide-vue-next'
import { PopoverRoot, PopoverAnchor, PopoverPortal, PopoverContent } from 'reka-ui'
import { ref } from 'vue'
import Menu from '@/components/ui/Menu.vue'
import MenuItem from '@/components/ui/MenuItem.vue'
import IconTooltip from '@/components/ui/IconTooltip.vue'

export type LabelSort = 'custom' | 'alpha' | 'color'

defineProps<{ mode: LabelSort }>()
const emit = defineEmits<{
  add: []
  select: [mode: LabelSort]
}>()

// "Label options" menu — Add labels + sort mode, mirroring the Tags menu (plus a
// "Sort by color" since labels carry a color).
const open = ref(false)
const triggerRef = ref<HTMLElement | null>(null)
// Add labels starts the inline add row, so the menu must get out of the way →
// close. Sort is a quick toggle — leave the menu open to flip without reopening.
function addLabels() {
  open.value = false
  emit('add')
}
function select(mode: LabelSort) {
  emit('select', mode)
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <IconTooltip label="Label options" side="bottom">
      <button
        ref="triggerRef"
        type="button"
        class="flex h-10 items-center justify-center rounded-lg px-3 py-2 hover:bg-button-hovered focus:outline-none"
        aria-label="Label options"
        @click="open = !open"
      >
        <Settings2 class="size-4" :stroke-width="1.5" />
      </button>
    </IconTooltip>
    <PopoverAnchor :reference="triggerRef || undefined" class="hidden" />
    <PopoverPortal>
      <PopoverContent align="start" :side-offset="4" class="z-50 w-64 outline-none">
        <Menu>
          <!-- Add labels (with trailing +) -->
          <button
            type="button"
            class="flex h-8 min-h-6 w-full shrink-0 items-center gap-2 rounded-sm p-2 text-left hover:bg-secondary-background focus:outline-none"
            @click="addLabels"
          >
            <span class="min-w-0 flex-1 truncate text-sm leading-normal text-base-foreground">
              Add labels
            </span>
            <Plus class="size-4 shrink-0 text-base-foreground" :stroke-width="1.5" />
          </button>

          <div class="h-px w-full shrink-0 bg-border-subtle" />

          <MenuItem :checked="mode === 'custom'" :reserve-trailing="true" @select="select('custom')">
            Sort by custom
          </MenuItem>
          <MenuItem :checked="mode === 'alpha'" :reserve-trailing="true" @select="select('alpha')">
            Sort by alphabet (A → Z)
          </MenuItem>
          <MenuItem :checked="mode === 'color'" :reserve-trailing="true" @select="select('color')">
            Sort by color
          </MenuItem>
        </Menu>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
