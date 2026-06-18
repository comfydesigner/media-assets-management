<script setup lang="ts">
import { Settings2 } from 'lucide-vue-next'
import { PopoverRoot, PopoverAnchor, PopoverPortal, PopoverContent } from 'reka-ui'
import { ref } from 'vue'
import Menu from '@/components/ui/Menu.vue'
import MenuItem from '@/components/ui/MenuItem.vue'
import IconTooltip from '@/components/ui/IconTooltip.vue'

export type TagSort = 'custom' | 'alpha'

defineProps<{ mode: TagSort }>()
const emit = defineEmits<{
  select: [mode: TagSort]
}>()

// "Tag options" menu: sort mode only. (Tags are created from an asset's tag input,
// not here — the empty-tag-first flow wasn't worth a menu entry.)
const open = ref(false)
const triggerRef = ref<HTMLElement | null>(null)
// Sort is a quick toggle (like the Views menu) — leave the menu open so it can be
// flipped without reopening each time.
function select(mode: TagSort) {
  emit('select', mode)
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <!-- Controlled open via the button's own @click + a PopoverAnchor for
         positioning. Chaining PopoverTrigger inside IconTooltip's TooltipTrigger
         (double `as-child`) breaks reka's click forwarding → the button did
         nothing (same fix as ViewsMenu). -->
    <IconTooltip label="Tag options" side="bottom">
      <button
        ref="triggerRef"
        type="button"
        class="flex h-10 items-center justify-center rounded-lg px-3 py-2 hover:bg-button-hovered focus:outline-none"
        aria-label="Tag options"
        @click="open = !open"
      >
        <Settings2 class="size-4" :stroke-width="1.5" />
      </button>
    </IconTooltip>
    <PopoverAnchor :reference="triggerRef || undefined" class="hidden" />
    <PopoverPortal>
      <PopoverContent align="start" :side-offset="4" class="z-50 w-64 outline-none">
        <Menu>
          <MenuItem
            :checked="mode === 'custom'"
            :reserve-trailing="true"
            @select="select('custom')"
          >
            Sort by custom
          </MenuItem>
          <MenuItem
            :checked="mode === 'alpha'"
            :reserve-trailing="true"
            @select="select('alpha')"
          >
            Sort by alphabet (A → Z)
          </MenuItem>
        </Menu>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
