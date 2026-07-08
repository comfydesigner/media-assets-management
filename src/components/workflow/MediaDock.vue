<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ArrowLeft, ChevronRight, ExternalLink, Folder } from 'lucide-vue-next'
import AssetCard from '@/components/gallery/AssetCard.vue'
import AssetListRow from '@/components/gallery/AssetListRow.vue'
import { colorLabelById } from '@/components/gallery/labels'
import ContextMenu from '@/components/gallery/ContextMenu.vue'
import ViewsMenu from '@/components/gallery/ViewsMenu.vue'
import DockSearch from '@/components/gallery/DockSearch.vue'
import DockFilterMenu from '@/components/gallery/DockFilterMenu.vue'
import FilterChips from '@/components/gallery/FilterChips.vue'
import DockEmptyState from '@/components/gallery/DockEmptyState.vue'
import ProjectSelect from '@/components/panel/ProjectSelect.vue'
import DockDetailsPopover from '@/components/gallery/DockDetailsPopover.vue'
import LightboxInspector from '@/components/gallery/LightboxInspector.vue'
import QuickLook from '@/components/gallery/QuickLook.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import IconTooltip from '@/components/ui/IconTooltip.vue'
import SelectionToolbar from '@/components/gallery/SelectionToolbar.vue'
import { toast } from 'vue-sonner'
import { ALL_PROJECTS, useGalleryFilters } from '@/composables/useGalleryFilters'
import { useAssetSelection } from '@/composables/useAssetSelection'
import { useAssetDrag } from '@/composables/useAssetDrag'
import { useTabs } from '@/composables/useTabs'
import { useExperiments } from '@/composables/useExperiments'
import { DOCK_SIZE_BREAKPOINTS, type Category, type DockLayout } from '@/components/gallery/types'

defineEmits<{ openMedia: [] }>()

// Shared gallery state (singleton) — the dock and the Media Assets tab show the
// same assets/filters/drill, so switching/opening the tab preserves the view.
const f = useGalleryFilters()
// Display-only color label per card (undefined when unlabeled).
const colorOf = (name: string) => colorLabelById(f.assetColors[name])
const colorDotFor = (name: string) => colorOf(name)?.dot
const colorNameFor = (name: string) => colorOf(name)?.name

const TABS: { id: Category; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'generated', label: 'Generated' },
  { id: 'imported', label: 'Uploaded' },
]

// Filter menu (opened by its own button OR the search's Tab shortcut).
const filterMenu = ref<InstanceType<typeof DockFilterMenu> | null>(null)

// Dock root (the details popover anchors to its right edge) + the vertical level
// of the asset that triggered "Show details".
const rootRef = ref<HTMLElement | null>(null)
const detailsAnchorY = ref(0)

// Dock view mode (List / Grid: Small / Grid: Large), set from the Views menu.
const dockLayout = ref<DockLayout>('grid-small')
// Grid columns from the size's min-width breakpoint (responsive auto-fill, same
// model as the gallery), so Small packs more/smaller tiles than Large.
const gridStyle = computed(() => {
  if (dockLayout.value === 'list') return {}
  const bp = DOCK_SIZE_BREAKPOINTS[dockLayout.value]
  return { gridTemplateColumns: `repeat(auto-fill, minmax(${bp.min}px, 1fr))` }
})

// Name/details visibility (shared with the gallery). Affects the dock's GRID
// cards; the list view is inherently a name+meta row. Both hidden → equal gaps.
const showName = computed(() => f.viewOptions.value.showName)
const showDetails = computed(() => f.viewOptions.value.showDetails)
const showLabels = computed(() => f.viewOptions.value.showLabels)
const infoHidden = computed(() => !showName.value && !showDetails.value)

// Committed dock search query (filters the grid by asset name).
const searchQuery = ref('')

/* ── Project navigation style (demo switch) ───────────────────────────────────
 * Two designs toggled from the top-bar switcher (useExperiments.dockProjectStyle):
 *   'breadcrumb' — the title is "Media Assets › Project ⌄" (ProjectSelect).
 *   'folders'    — Google Drive-style: a folder grid at the root + the loose
 *                  (unfiled) assets, drill into a project, header breadcrumb. */
const experiments = useExperiments()
const projectStyle = computed(() => experiments.dockProjectStyle)
const rootProjectName = computed(() => ALL_PROJECTS)
const atProjectRoot = computed(() => f.selectedProject.value === rootProjectName.value)
// Dock scope list — the tab's projects MINUS the "All projects" firehose: in a
// workflow you pick a specific project (or My Workflows), not "everything". Also
// the folders-grid set (My Workflows + named projects).
const dockProjects = computed(() => f.projects.value.filter((p) => p.name !== ALL_PROJECTS))
const projectFolders = dockProjects
// Folders-mode root = Drive "My Drive": the folder grid + the loose/unfiled
// assets (no project). `showFolders` additionally hides the grid while searching.
const atFoldersRoot = computed(
  () => projectStyle.value === 'folders' && atProjectRoot.value && !f.drilledJobId.value,
)
const showFolders = computed(() => atFoldersRoot.value && !searchQuery.value.trim())
function openFolder(name: string) {
  f.selectProject(name)
}
function exitFolder() {
  f.selectProject(rootProjectName.value)
}

const visibleAssets = computed(() => {
  // Drilled into a job → show its outputs as-is (no search filter; the search row
  // is hidden in that state). Otherwise the grouped/flat list + the dock search.
  // At the folders-mode root the asset grid is hidden entirely (folders only),
  // except while searching — then we search across everything.
  if (f.drilledJobId.value) return f.displayAssets.value
  const q = searchQuery.value.trim().toLowerCase()
  const base = f.displayAssets.value
  return q ? base.filter((a) => a.name.toLowerCase().includes(q)) : base
})

// Collapse the title + tabs rows when scrolling the grid DOWN; reveal them the
// moment the user scrolls back UP (Figma 1797-26563). The search row stays
// pinned. The grid itself is the scroll container.
//
// Two boundary guards keep it from glitching:
//   • At the BOTTOM, collapsing grows the viewport and clamps scrollTop, which
//     fires a phantom "scrolled up" event → re-expand → re-clamp → oscillate
//     (the jitter on a fast scroll-to-bottom). So near the bottom we stay
//     collapsed and ignore that upward event.
//   • If the content doesn't overflow (e.g. a small project, or collapsing
//     itself removed the overflow), keep the header SHOWN — otherwise it can get
//     stranded collapsed with no scrollbar left to scroll back up and reveal it.
const headerCollapsed = ref(false)
let lastScrollTop = 0
function onGridScroll(e: Event) {
  const el = e.target as HTMLElement
  const top = el.scrollTop
  const overflow = el.scrollHeight - el.clientHeight
  const nearBottom = overflow - top <= 8
  let next = headerCollapsed.value
  if (overflow <= 8) next = false
  else if (top <= 4) next = false
  else if (nearBottom) next = true
  else if (top > lastScrollTop + 6) next = true
  else if (top < lastScrollTop - 6) next = false
  headerCollapsed.value = next
  lastScrollTop = top
}

/* ── Resizable width (drag the right edge) ────────────────────────────────────
   The current width is the MIN; the MAX is opinionatedly half the viewport (a
   full-width dock would swamp the canvas). The grid reflows via its responsive
   `auto-fill minmax` columns (DOCK_SIZE_BREAKPOINTS), which is why those needed a
   range and not a fixed size. */
const MIN_DOCK_W = 320
const dockWidth = ref(MIN_DOCK_W)
// Selection toolbar: below this dock width it renders the compact in-flow pill
// (icon-only, fills the panel); at/above it swaps to the gallery's full labeled
// pill, which is `w-fit` (its own max width) and stays centered on the dock.
// Threshold leaves a margin around the ~470px-wide full pill so it never spills
// past the dock edges (the dock's bottom == viewport bottom, so `fixed bottom-6`
// lands at the dock floor).
const DOCK_TOOLBAR_FULL_W = 520
const toolbarFull = computed(() => dockWidth.value >= DOCK_TOOLBAR_FULL_W)
// Dock left edge is fixed (it sits right after the 56px rail); measured once on
// mount + on viewport resize so the full pill can be centered on the dock.
const dockLeft = ref(0)
function measureDockLeft() {
  const r = rootRef.value?.getBoundingClientRect()
  if (r) dockLeft.value = r.left
}
const dockCenterX = computed(() => dockLeft.value + dockWidth.value / 2)
// Real browsers always report a valid innerWidth; the fallbacks just guard a
// transient 0 (e.g. during init) so the dock isn't accidentally pinned to its min.
const maxDockW = () =>
  Math.max(MIN_DOCK_W, Math.round((window.innerWidth || document.documentElement.clientWidth || 1920) / 2))
let resizeStartX = 0
let resizeStartW = 0
function onResizeMove(e: PointerEvent) {
  dockWidth.value = Math.max(MIN_DOCK_W, Math.min(maxDockW(), resizeStartW + (e.clientX - resizeStartX)))
}
function onResizeUp() {
  window.removeEventListener('pointermove', onResizeMove)
  window.removeEventListener('pointerup', onResizeUp)
  document.body.style.userSelect = ''
  document.body.style.cursor = ''
}
function onResizeStart(e: PointerEvent) {
  if (e.button !== 0) return
  e.preventDefault()
  resizeStartX = e.clientX
  resizeStartW = dockWidth.value
  document.body.style.userSelect = 'none'
  document.body.style.cursor = 'col-resize'
  window.addEventListener('pointermove', onResizeMove)
  window.addEventListener('pointerup', onResizeUp)
}
// If the viewport shrinks below 2× the current dock width, pull the dock in.
function reclampDock() {
  dockWidth.value = Math.min(dockWidth.value, maxDockW())
  measureDockLeft()
}
onMounted(() => {
  measureDockLeft()
  window.addEventListener('resize', reclampDock)
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', reclampDock)
  window.removeEventListener('pointermove', onResizeMove)
  window.removeEventListener('pointerup', onResizeUp)
})

const sel = f.selectedAssets
// Exact parity with the main gallery: plain/Cmd/Shift click + marquee + the same
// right-click context menu.
const {
  containerRef,
  marquee,
  onCardClick,
  onPointerDown,
  menu,
  onCardContextMenu,
  onCardMore,
  openSelectionMenu,
  closeMenu,
} = useAssetSelection(
  () => visibleAssets.value,
  sel,
  () => f.openInspect(),
  true,
  () => f.openQuickLook(),
  () => onMenuAction('details'), // "I" → toggle the details popover (same as the menu)
  (n) => f.toggleLabelDigit(n), // 1..5 → toggle the Nth color label
)

// Delete confirmation (AlertDialog) — toolbar/context-menu delete routes here.
const confirmDeleteOpen = ref(false)
const deleteCount = computed(() => sel.size)
function requestDelete() {
  if (deleteCount.value > 0) confirmDeleteOpen.value = true
}
function doDelete() {
  f.deleteSelected()
  confirmDeleteOpen.value = false
}

// Publish confirmation — context-menu Publish / Publish all routes here.
const confirmPublishOpen = ref(false)
const publishTarget = ref<string | undefined>()
const publishCount = computed(() => f.selectedDraftCount.value)
const publishNoun = computed(() => (publishCount.value === 1 ? 'asset' : 'assets'))
const publishTitle = computed(() =>
  publishTarget.value
    ? `Publish ${publishCount.value} ${publishNoun.value} to ${publishTarget.value}?`
    : `Publish ${publishCount.value} ${publishNoun.value}?`,
)
const publishDescription = computed(() => {
  const subj = publishCount.value === 1 ? 'This asset' : `These ${publishCount.value} assets`
  return publishTarget.value
    ? `${subj} will be filed into ${publishTarget.value} and shared with everyone in the project.`
    : `${subj} will be shared with everyone in the project.`
})
function requestPublish(target?: string) {
  publishTarget.value = target
  if (publishCount.value > 0) confirmPublishOpen.value = true
}
function doPublish() {
  const n = publishCount.value
  const target = publishTarget.value
  f.publishSelected(target)
  confirmPublishOpen.value = false
  toast.success(`${n} ${n === 1 ? 'asset' : 'assets'} published${target ? ` to ${target}` : ''}`)
}

const drag = useAssetDrag()
const tabs = useTabs()
function onMenuAction(id: string, target?: string) {
  if (id === 'favorite') f.favoriteSelected()
  else if (id === 'publish') requestPublish(target)
  else if (id === 'delete') requestDelete()
  else if (id === 'inspect') f.openInspect()
  else if (id === 'details') {
    // Toggle: "Show details" opens it (anchored to the card's IMAGE top), "Hide
    // details" closes it.
    if (f.detailsOpen.value) {
      f.closeDetails()
    } else {
      let y = menu.value?.y ?? 0
      const name = f.detailAsset.value?.name
      if (name && containerRef.value) {
        const idx = visibleAssets.value.findIndex((a) => a.name === name)
        const card = containerRef.value.querySelectorAll('button[aria-pressed]')[idx]
        const thumb = card?.querySelector('[data-thumb]') ?? card
        if (thumb) y = thumb.getBoundingClientRect().top
      }
      detailsAnchorY.value = y
      f.openDetails()
    }
  }
  else if (id === 'insert') {
    // `target` is the chosen tab id — insert into any workflow-kind tab.
    const tab = tabs.tabs.value.find((t) => t.id === target)
    if (tab?.kind === 'workflow') {
      drag.requestInsert([...sel])
      tabs.navigate(tab.id)
    }
  } else if (id === 'open') {
    tabs.openAssetWorkflows([...sel])
  }
  // remaining actions stubbed — same as the tab.
}
</script>

<template>
  <div
    ref="rootRef"
    class="relative flex shrink-0 flex-col border-r border-border-default bg-base-background"
    :style="{ width: `${dockWidth}px` }"
  >
    <!-- Resize handle: drag the right edge to widen the dock (min = default,
         max = half the viewport). A thin hit-strip straddling the border that
         shows an azure line on hover/drag. -->
    <div
      class="group absolute -right-1 top-0 z-30 h-full w-2 cursor-col-resize"
      @pointerdown="onResizeStart"
    >
      <div class="absolute right-1 top-0 h-full w-px bg-transparent transition-colors group-hover:bg-azure-600" />
    </div>

    <!-- NORMAL header (title + Open · tabs · search · chips). Swapped for a single
         "← Back to all assets" bar while drilled into a job (Figma 1257-1388). -->
    <template v-if="!f.drilledJobId.value">
    <!-- Title + Tabs: collapse on scroll-down, reappear on scroll-up
         (Figma 1797-26563). grid-rows 1fr↔0fr animates the height; the inner
         wrapper is overflow-hidden so the rows clip cleanly while collapsing. -->
    <div
      class="grid transition-[grid-template-rows] duration-200 ease-out"
      :class="headerCollapsed ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'"
    >
      <div
        class="overflow-hidden transition-opacity duration-200"
        :class="headerCollapsed ? 'opacity-0' : 'opacity-100'"
      >
        <!-- Title — symmetric 13px vertical padding (was h-12 + items-center): the
             "Open" button's vertical center lines up with the canvas "Graph" button
             to its right (inset from the canvas top), with balanced breathing room
             above AND below before the divider. -->
        <div class="flex items-center justify-between gap-2 px-4 py-[13px]">
          <!-- Breadcrumb style: title doubles as "Media Assets › Project ⌄" (the
               project name opens the switcher; "Media Assets" steps back to all).
               Folders style: a plain title — projects live in the folder grid. -->
          <ProjectSelect
            v-if="projectStyle === 'breadcrumb'"
            variant="breadcrumb"
            root-crumb="Media Assets"
            :projects="dockProjects"
            :selected="f.selectedProject.value"
            @select="f.selectProject"
          />
          <!-- Folders style: plain title at the root (folder grid); a header
               breadcrumb "Assets › Project" once you're inside a project folder
               (containment — the folder is the asset's home). "Assets" steps back
               to the folder grid. -->
          <div v-else-if="!atProjectRoot" class="flex min-w-0 items-center gap-0.5 text-sm">
            <!-- Back anchor stays pinned + legible; the project name (trailing
                 crumb) truncates, with a tooltip for the full name. -->
            <button
              type="button"
              class="shrink-0 rounded px-1 py-0.5 font-medium text-muted-foreground transition-colors hover:bg-button-hovered hover:text-base-foreground focus:outline-none"
              @click="exitFolder"
            >
              Media Assets
            </button>
            <ChevronRight class="size-3.5 shrink-0 text-muted-foreground" :stroke-width="1.5" />
            <IconTooltip :label="f.selectedProject.value" side="bottom">
              <span class="min-w-0 truncate font-medium text-base-foreground">{{ f.selectedProject.value }}</span>
            </IconTooltip>
          </div>
          <span v-else class="text-sm font-medium text-base-foreground">Media Assets</span>
          <!-- Icon-only (tooltip explains it) to free real estate for the project
               name in the breadcrumb — the full Media Assets tab isn't open by
               default, so this is the way to expand. -->
          <IconTooltip label="Open in Media Assets tab" side="bottom">
            <button
              class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary-background text-base-foreground transition-colors hover:bg-button-hovered focus:outline-none"
              aria-label="Open in Media Assets tab"
              @click="$emit('openMedia')"
            >
              <ExternalLink class="size-4" :stroke-width="1.5" />
            </button>
          </IconTooltip>
        </div>

        <!-- Divider under the header, above the category tabs. -->
        <div class="h-px w-full bg-border-subtle" />

        <!-- Tabs -->
        <div class="flex items-center gap-1 px-4 pt-3">
          <button
            v-for="t in TABS"
            :key="t.id"
            type="button"
            class="flex h-8 items-center rounded-lg px-2.5 text-sm transition-colors"
            :class="
              f.activeCategory.value === t.id
                ? 'bg-secondary-background text-base-foreground'
                : 'text-muted-foreground hover:text-base-foreground'
            "
            @click="f.selectCategory(t.id)"
          >
            {{ t.label }}
          </button>
        </div>
      </div>
    </div>

    <!-- Search + actions (filled variant: background fill, no outline) -->
    <div class="flex items-center gap-2 px-4 py-3">
      <!-- flex-1 up to a max-width, then it stops stretching; the row is
           justify-start so the Filter/Views buttons sit right after it (the extra
           width becomes trailing space, not a giant search field). -->
      <DockSearch
        v-model="searchQuery"
        class="min-w-0 max-w-[420px] flex-1"
        @filter="filterMenu?.openMenu()"
      />
      <DockFilterMenu ref="filterMenu" :filters="f" />
      <ViewsMenu
        variant="dock"
        :show-sort="true"
        :sort-order="f.sortOrder.value"
        :view-options="f.viewOptions.value"
        :browse="f.mode.value === 'browse'"
        :dock-layout="dockLayout"
        @update:sort-order="f.sortOrder.value = $event"
        @update:view-options="f.viewOptions.value = $event"
        @update:dock-layout="dockLayout = $event"
      />
    </div>

    <!-- Applied filter chips (Figma 1778-19586). Tag chips filter the grid; the
         mock metadata chips are display-only, same as the gallery tab. Collapses
         on scroll-down alongside the title + tabs (Figma 1797-26563) — only the
         search row stays pinned. -->
    <div
      class="grid transition-[grid-template-rows] duration-200 ease-out"
      :class="headerCollapsed ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'"
    >
      <div
        class="overflow-hidden transition-opacity duration-200"
        :class="headerCollapsed ? 'opacity-0' : 'opacity-100'"
      >
        <FilterChips :filters="f" clear-label="Clear all" clear-align="end" class="px-4 pb-2" />
      </div>
    </div>

    </template>

    <!-- DRILLED into a job: keep the panel title, swap everything else for a single
         "← Back to all assets" bar (Figma 1257-1388). The grid below shows just that
         job's outputs (visibleAssets → f.displayAssets). -->
    <template v-else>
      <!-- size-8 title row matches the normal header's Open-button height, so the
           header doesn't change size when entering/leaving a job. Icon-only Open
           (tooltip) — it carries the DRILLED state to the tab (shared state). -->
      <div class="flex items-center justify-between px-4 py-[13px]">
        <span class="flex h-8 items-center text-sm font-medium text-base-foreground">Media Assets</span>
        <IconTooltip label="Open in Media Assets tab" side="bottom">
          <button
            class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary-background text-base-foreground transition-colors hover:bg-button-hovered focus:outline-none"
            aria-label="Open in Media Assets tab"
            @click="$emit('openMedia')"
          >
            <ExternalLink class="size-4" :stroke-width="1.5" />
          </button>
        </IconTooltip>
      </div>
      <div class="h-px w-full bg-border-subtle" />
      <div class="px-4 py-3">
        <button
          type="button"
          class="flex h-8 items-center gap-1.5 rounded-lg bg-secondary-background px-2.5 text-sm leading-normal text-base-foreground transition-colors hover:bg-button-hovered focus:outline-none"
          @click="f.exitJob()"
        >
          <ArrowLeft class="size-4" :stroke-width="1.5" />
          Back to all assets
        </button>
      </div>
    </template>

    <!-- Divider between the header controls and the asset grid -->
    <div class="h-px w-full bg-border-subtle" />

    <!-- Grid -->
    <div
      ref="containerRef"
      class="relative min-h-0 flex-1 select-none overflow-y-auto px-3"
      @pointerdown="onPointerDown"
      @scroll="onGridScroll"
    >
      <!-- Folders style (root): a Google Drive-style folder grid above the assets.
           The PROJECTS / ASSETS labels are sticky (same as the Save node's
           variable-picker subheaders). Headers + folder grid + asset grid are all
           direct children of THIS scroll container so sticky pins to its viewport. -->
      <template v-if="showFolders">
        <!-- Divider lead-in via MARGIN (not padding) so the header's own padding
             stays identical to the ASSETS header — the margin scrolls away when
             the header pins, keeping both pinned headers consistent. -->
        <div class="sticky top-0 z-10 mt-2 bg-base-background px-1 pb-2 pt-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Projects
        </div>
        <div class="grid grid-cols-2 gap-2 pb-3 pt-2">
          <!-- Tooltip surfaces the full project name, since chips truncate at this
               width. -->
          <IconTooltip v-for="p in projectFolders" :key="p.name" :label="p.name" side="top">
            <button
              type="button"
              class="flex items-center gap-2 rounded-lg bg-secondary-background p-2.5 text-left transition-colors hover:bg-button-hovered focus:outline-none"
              @click="openFolder(p.name)"
            >
              <Folder class="size-4 shrink-0 text-muted-foreground" :stroke-width="1.5" />
              <span class="min-w-0 flex-1 truncate text-sm leading-normal text-base-foreground">{{ p.name }}</span>
              <span class="shrink-0 text-xs leading-normal text-muted-foreground">{{ p.count }}</span>
            </button>
          </IconTooltip>
        </div>
      </template>

      <!-- Asset grid — hidden at the folders-mode root (which is folders only),
           shown when scoped into a project, in breadcrumb mode, or while searching. -->
      <template v-if="!showFolders">
      <!-- List view (Figma 1780-35593 row): thumbnail + name + meta, hover fills. -->
      <div v-if="visibleAssets.length && dockLayout === 'list'" class="flex flex-col gap-0.5 py-2">
        <AssetListRow
          v-for="(a, i) in visibleAssets"
          :key="a.name"
          v-bind="a"
          :selected="sel.has(a.name)"
          :group-count="f.groupCounts.value[a.name] ?? 0"
          :color-dot="colorDotFor(a.name)"
          :color-name="colorNameFor(a.name)"
          :show-labels="showLabels"
          @select="onCardClick(i, $event)"
          @contextmenu="onCardContextMenu(a.name, $event)"
          @toggle-favorite="f.favoriteFromCard(a.name)"
          @menu="onCardMore(a.name, $event)"
          @inspect="f.openInspect(a.name)"
          @open-group="f.openJob(a.jobId)"
        />
      </div>

      <!-- Grid view — responsive columns from the size's min-width breakpoint. -->
      <div
        v-else-if="visibleAssets.length"
        class="grid gap-x-1 py-2"
        :class="infoHidden ? 'gap-y-1' : 'gap-y-3'"
        :style="gridStyle"
      >
        <AssetCard
          v-for="(a, i) in visibleAssets"
          :key="a.name"
          v-bind="a"
          :show-name="showName"
          :show-details="showDetails"
          :show-labels="showLabels"
          :group-count="f.groupCounts.value[a.name] ?? 0"
          :color-dot="colorDotFor(a.name)"
          :color-name="colorNameFor(a.name)"
          :selected="sel.has(a.name)"
          @select="onCardClick(i, $event)"
          @contextmenu="onCardContextMenu(a.name, $event)"
          @toggle-favorite="f.favoriteFromCard(a.name)"
          @menu="onCardMore(a.name, $event)"
          @inspect="f.openInspect(a.name)"
          @open-group="f.openJob(a.jobId)"
        />
      </div>

      <!-- Empty states (Figma 1778-20596 / 1778-20442). search → favorites
           (Favorited filter, no matches) → filtered → empty library. -->
      <DockEmptyState
        v-else
        class="px-1"
        :query="searchQuery"
        :favorites-only="f.favorited.value"
        :filtered="f.anyFilterApplied.value"
        @reset="searchQuery = ''"
      />
      </template>

    </div>

    <!-- Marquee rectangle — fixed/viewport coords (teleported), matches the gallery. -->
    <Teleport to="body">
      <div
        v-if="marquee"
        class="pointer-events-none fixed z-30 rounded-[2px] border border-azure-600 bg-azure-600/10"
        :style="{
          left: `${marquee.left}px`,
          top: `${marquee.top}px`,
          width: `${marquee.width}px`,
          height: `${marquee.height}px`,
        }"
      />
    </Teleport>

    <!-- Selection toolbar. Narrow dock → condensed in-flow pill (icon-only, fills
         the panel). Wide dock (>= DOCK_TOOLBAR_FULL_W) → the gallery's full labeled
         pill, `w-fit` (its own max width) and centered on the dock via centerX.
         Both sit `bottom-6` off the dock floor. -->
    <template v-if="sel.size">
      <div v-if="!toolbarFull" class="absolute inset-x-0 bottom-6 z-20 px-3">
        <SelectionToolbar
          :count="f.selectionCount.value"
          condensed
          :favorited="f.allSelectedFavorited.value"
          @clear="f.clearSelection"
          @favorite="f.toggleFavoriteSelected"
          @delete="requestDelete"
          @more="openSelectionMenu"
        />
      </div>
      <SelectionToolbar
        v-else
        :count="f.selectionCount.value"
        :center-x="dockCenterX"
        :favorited="f.allSelectedFavorited.value"
        @clear="f.clearSelection"
        @favorite="f.toggleFavoriteSelected"
        @delete="requestDelete"
        @more="openSelectionMenu"
      />
    </template>

    <!-- Right-click context menu (same component as the tab). Teleported to body
         to escape the dock's overflow; follows the app theme. -->
    <Teleport to="body">
      <div v-if="menu">
        <ContextMenu
          :x="menu.x"
          :y="menu.y"
          :multiple="menu.multiple"
          :placement="menu.placement"
          :width="menu.width"
          :filters="f"
          :details-open="f.detailsOpen.value"
          @close="closeMenu"
          @action="onMenuAction"
        />
      </div>
    </Teleport>

    <!-- "Show details" → floating popover beside the dock (Figma 1812-70678). -->
    <DockDetailsPopover
      v-if="f.detailsOpen.value"
      :filters="f"
      :anchor-el="rootRef"
      :anchor-y="detailsAnchorY"
      @close="f.closeDetails"
    />

    <LightboxInspector v-if="f.inspectOpen.value" :filters="f" />

    <QuickLook v-if="f.quickLookOpen.value" :filters="f" />

    <ConfirmDialog
      v-model:open="confirmDeleteOpen"
      :title="`Delete ${deleteCount} ${deleteCount === 1 ? 'asset' : 'assets'}?`"
      :description="`${deleteCount === 1 ? 'This asset' : `These ${deleteCount} assets`} will be removed from your library. This can't be undone.`"
      destructive
      confirm-label="Delete"
      @confirm="doDelete"
    />

    <ConfirmDialog
      v-model:open="confirmPublishOpen"
      :title="publishTitle"
      :description="publishDescription"
      inverted
      confirm-label="Publish"
      @confirm="doPublish"
    />
  </div>
</template>
