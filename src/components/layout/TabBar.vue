<script setup lang="ts">
import { FlaskConical, Folders, Plus, User } from 'lucide-vue-next'
import { PopoverRoot, PopoverAnchor, PopoverPortal, PopoverContent } from 'reka-ui'
import { computed, ref } from 'vue'
import WorkflowTab from './WorkflowTab.vue'
import ThemeToggle from './ThemeToggle.vue'
import RandomizeButton from './RandomizeButton.vue'
import IconTooltip from '@/components/ui/IconTooltip.vue'
import Menu from '@/components/ui/Menu.vue'
import MenuItem from '@/components/ui/MenuItem.vue'
import { useExperiments } from '@/composables/useExperiments'
import type { TabDef } from '@/composables/useTabs'

const experiments = useExperiments()
// Flask lights up when ANY experiment is on.
const anyExperimentOn = computed(
  () =>
    experiments.headerLayoutSwitcher ||
    experiments.tagMatchAny ||
    experiments.favorites ||
    experiments.coloredCreatorBadges,
)
const expOpen = ref(false)
const expTrigger = ref<HTMLElement | null>(null)

// Demo switcher: flip the dock's project navigation between the two designs
// (breadcrumb vs. Google Drive folders) so both can be shown to the team.
const styleOpen = ref(false)
const styleTrigger = ref<HTMLElement | null>(null)

defineProps<{
  tabs: TabDef[]
  activeId: string
  /** Show the dev "shuffle names" button (media tab only). */
  showShuffle?: boolean
}>()
defineEmits<{
  navigate: [id: string]
  close: [id: string]
  add: []
  shuffle: []
}>()
</script>

<template>
  <div
    class="flex h-9 items-center justify-between border-b border-border-default bg-workflow-tab-background shadow-floating-dark"
  >
    <!-- Left -->
    <div class="flex h-full items-center">
      <!-- Workflow tabs -->
      <WorkflowTab
        v-for="tab in tabs"
        :key="tab.id"
        :label="tab.label"
        :icon="tab.icon"
        :selected="tab.id === activeId"
        :closable="true"
        @select="$emit('navigate', tab.id)"
        @close="$emit('close', tab.id)"
      />

      <!-- Plus -->
      <IconTooltip label="New tab" side="bottom">
        <button
          type="button"
          class="flex h-full items-center border-l border-workflow-tab-border px-[18px] py-[11px] hover:bg-button-hovered"
          aria-label="New tab"
          @click="$emit('add')"
        >
          <Plus class="size-4" :stroke-width="1.5" />
        </button>
      </IconTooltip>
    </div>

    <!-- Right -->
    <div class="flex h-full items-center gap-1 pr-2">
      <RandomizeButton v-if="showShuffle" @randomize="$emit('shuffle')" />

      <!-- Demo switcher: dock project navigation style (breadcrumb vs. Drive
           folders). Lives in the dev-icon cluster so both can be shown live. -->
      <PopoverRoot v-model:open="styleOpen">
        <IconTooltip label="Dock project UI (demo)" side="bottom">
          <button
            ref="styleTrigger"
            type="button"
            class="flex size-7 items-center justify-center rounded-md text-base-foreground transition-colors hover:bg-button-hovered focus:outline-none"
            aria-label="Dock project UI (demo)"
            @click="styleOpen = !styleOpen"
          >
            <Folders class="size-4" :stroke-width="1.5" />
          </button>
        </IconTooltip>
        <PopoverAnchor :reference="styleTrigger || undefined" class="hidden" />
        <PopoverPortal>
          <PopoverContent align="end" :side-offset="6" class="z-50 w-72 outline-none">
            <Menu>
              <div class="px-2 pb-1 pt-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Dock project UI
              </div>
              <MenuItem
                :checked="experiments.dockProjectStyle === 'breadcrumb'"
                :reserve-trailing="true"
                @select="experiments.dockProjectStyle = 'breadcrumb'"
              >
                Breadcrumb (Media Assets › Project)
              </MenuItem>
              <MenuItem
                :checked="experiments.dockProjectStyle === 'folders'"
                :reserve-trailing="true"
                @select="experiments.dockProjectStyle = 'folders'"
              >
                Google Drive folders
              </MenuItem>
            </Menu>
          </PopoverContent>
        </PopoverPortal>
      </PopoverRoot>

      <!-- "Future options" — prototype feature flags in a small menu. Lit when any
           experiment is on. -->
      <PopoverRoot v-model:open="expOpen">
        <IconTooltip label="Future options" side="bottom">
          <button
            ref="expTrigger"
            type="button"
            class="flex size-7 items-center justify-center rounded-md transition-colors hover:bg-button-hovered focus:outline-none"
            :class="anyExperimentOn ? 'text-azure-600' : 'text-base-foreground'"
            aria-label="Future options"
            :aria-pressed="anyExperimentOn"
            @click="expOpen = !expOpen"
          >
            <FlaskConical class="size-4" :stroke-width="1.5" />
          </button>
        </IconTooltip>
        <PopoverAnchor :reference="expTrigger || undefined" class="hidden" />
        <PopoverPortal>
          <PopoverContent align="end" :side-offset="6" class="z-50 w-72 outline-none">
            <Menu>
              <div class="px-2 pb-1 pt-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Future options
              </div>
              <MenuItem
                :checked="experiments.headerLayoutSwitcher"
                :reserve-trailing="true"
                @select="experiments.headerLayoutSwitcher = !experiments.headerLayoutSwitcher"
              >
                Layout switcher on header
              </MenuItem>
              <MenuItem
                :checked="experiments.tagMatchAny"
                :reserve-trailing="true"
                @select="experiments.tagMatchAny = !experiments.tagMatchAny"
              >
                Match any applied tag (union)
              </MenuItem>
              <MenuItem
                :checked="experiments.favorites"
                :reserve-trailing="true"
                @select="experiments.favorites = !experiments.favorites"
              >
                Favorites (star)
              </MenuItem>
              <MenuItem
                :checked="experiments.coloredCreatorBadges"
                :reserve-trailing="true"
                @select="experiments.coloredCreatorBadges = !experiments.coloredCreatorBadges"
              >
                Colored creator badges
              </MenuItem>
            </Menu>
          </PopoverContent>
        </PopoverPortal>
      </PopoverRoot>
      <!-- Global light/dark toggle — available on every page, persists to
           localStorage. -->
      <ThemeToggle />
      <div class="flex size-9 items-center justify-center">
        <div
          class="flex size-6 items-center justify-center rounded-full bg-secondary-background"
        >
          <User class="size-4" :stroke-width="1.5" />
        </div>
      </div>
    </div>
  </div>
</template>
