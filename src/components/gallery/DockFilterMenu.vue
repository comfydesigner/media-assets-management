<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { Check, ChevronRight, ListFilter, Search } from 'lucide-vue-next'
import { type DateRange } from 'reka-ui'
import Tooltip from '@/components/ui/Tooltip.vue'
import TooltipTrigger from '@/components/ui/TooltipTrigger.vue'
import TooltipContent from '@/components/ui/TooltipContent.vue'
import RangeCalendar from '@/components/ui/RangeCalendar.vue'
import KeybindBadge from './KeybindBadge.vue'
import { colorLabelByName } from './labels'
import { DATE_PRESETS, FILTERS, filterByKey, type FilterDef } from './filters'
import { useExperiments } from '@/composables/useExperiments'
import type { useGalleryFilters } from '@/composables/useGalleryFilters'

// The dock's Filter button (Figma 1778-19586 / 1778-19593). Search is split out
// to DockSearch; this opens the filter command-palette. Linear-style CASCADING
// submenus (same flyout machinery as the right-click ContextMenu: hover-open,
// first-option aligned to the parent row, 2px overlap, collision flip, full
// keyboard nav). UNLIKE the tab SearchBar (which commits a value and returns to
// root), picking a value here just toggles it and the submenu STAYS OPEN, so you
// can assign several at once and watch the chips/checks accumulate. Right-aligned
// to the trigger so the flyout has room over the canvas. Root section padding
// mirrors the SearchBar's filter sections for visual consistency.
const props = defineProps<{ filters: ReturnType<typeof useGalleryFilters> }>()
const f = props.filters
const experiments = useExperiments()

const open = ref(false)
const btnRef = ref<HTMLElement | null>(null)
const rootRef = ref<HTMLElement | null>(null)
const subRef = ref<HTMLElement | null>(null)
const rootSearchRef = ref<HTMLInputElement | null>(null)
const subSearchRef = ref<HTMLInputElement | null>(null)

const query = ref('') // root: search the categories
const openSub = ref<string | null>(null) // category key whose submenu is open
const subQuery = ref('') // submenu: search the values
const active = ref(0) // active root category (keyboard / hover)
const subActive = ref(0) // active submenu value

// Hover is IGNORED until the pointer actually moves after the menu opens. When
// the menu is opened via keyboard (the search's Tab shortcut) it can appear
// directly under a stationary cursor, which fires `mouseenter` on whatever row
// sits beneath it — that would auto-open that category's submenu and steal the
// keyboard selection. We arm hover only on the first real `pointermove`.
const hoverReady = ref(false)
function onFirstPointerMove() {
  hoverReady.value = true
  window.removeEventListener('pointermove', onFirstPointerMove, true)
}

const MENU_W = 256
const SUB_OVERLAP = 2 // px the submenu overlaps the root edge (bridges hover)
const pos = ref({ left: 0, top: 0 }) // root menu position
const subPos = ref({ left: 0, top: 0 })
const subFlipped = ref(false) // submenu opened to the LEFT (collision)

/* ── Filter data ─────────────────────────────────────────────────────────── */
function optionsFor(key: string): string[] {
  if (key === 'tag') return f.tags
  if (key === 'date') return DATE_PRESETS
  // Labels are renameable → read the live names, not the static def options.
  if (key === 'label') return f.labelFilterOptions.value
  const def = filterByKey(key)
  const base = def.options ?? []
  // Single-select facets lead with the "all"/"everyone" (clear) option.
  return def.single && def.allLabel ? [def.allLabel, ...base] : base
}
function isApplied(key: string, value: string): boolean {
  if (key === 'tag') return f.selectedTags.has(value)
  const def = filterByKey(key)
  // Single facets: the "all" option is active when nothing is selected.
  if (def.single && value === def.allLabel) return (f.appliedFilters[key]?.size ?? 0) === 0
  return f.appliedFilters[key]?.has(value) ?? false
}
// Toggle filters (Favorited, Previews) each read/write a single bool ref.
function toggleApplied(def: FilterDef): boolean {
  return def.key === 'previews' ? f.previews.value : f.favorited.value
}
function activateToggle(def: FilterDef) {
  if (def.key === 'previews') f.togglePreviews()
  else f.toggleFavorited()
}
function appliedCount(def: FilterDef): number {
  if (def.kind === 'toggle') return toggleApplied(def) ? 1 : 0
  return def.key === 'tag' ? f.selectedTags.size : f.filterTypeCount(def.key)
}
function toggleOption(key: string, value: string) {
  if (f.filterValueConflict(key, value)) return // contradicts the other facet — ignore
  if (key === 'tag') {
    f.toggleTag(value)
    return
  }
  const def = filterByKey(key)
  // Single-select: replace with this value (or clear via the "all" option).
  if (def.single) f.setSingleFilter(key, value === def.allLabel ? '' : value)
  else f.toggleFilter(key, value)
}
const hasSub = (def: FilterDef) => def.kind !== 'toggle'

const rootCats = computed(() => {
  const q = query.value.trim().toLowerCase()
  return FILTERS.filter(
    (d) =>
      (d.key !== 'previews' || f.viewOptions.value.showPreviews) &&
      (d.key !== 'favorited' || experiments.favorites) &&
      (!q || d.label.toLowerCase().includes(q)),
  )
})
const projectCats = computed(() => rootCats.value.filter((d) => d.group === 'project'))
const attrCats = computed(() => rootCats.value.filter((d) => d.group === 'attribute'))
const metaCats = computed(() => rootCats.value.filter((d) => d.group === 'metadata'))
const rootNav = computed(() => [...projectCats.value, ...attrCats.value, ...metaCats.value]) // flat keyboard order
// Section order + labels, shared by the idle grouped view AND the search view.
const GROUP_LABELS: { key: FilterDef['group']; label: string }[] = [
  { key: 'project', label: 'Filter by project info' },
  { key: 'attribute', label: 'Filter by attribute' },
  { key: 'metadata', label: 'Filter by metadata' },
]
const catsFor = (k: FilterDef['group']) =>
  k === 'project' ? projectCats.value : k === 'attribute' ? attrCats.value : metaCats.value
const groups = computed(() =>
  GROUP_LABELS.map((g) => ({ label: g.label, cats: catsFor(g.key) })).filter((g) => g.cats.length),
)
const subValues = computed(() => {
  if (!openSub.value) return []
  if (openSub.value === 'date') return [] // Date drills into the range calendar, not a value list.
  const q = subQuery.value.trim().toLowerCase()
  return optionsFor(openSub.value).filter((v) => !q || v.toLowerCase().includes(q))
})
const subDef = computed(() => (openSub.value ? filterByKey(openSub.value) : null))

// Color swatch for a Label filter value ('' = "No label" → ring); null otherwise.
function labelDot(key: string, value: string): string | null {
  return key === 'label' ? (colorLabelByName(value)?.dot ?? '') : null
}

/* ── Flat value search (mirrors the tab SearchBar) ───────────────────────────
 * When the root search has text, we ALSO match VALUES across every category and
 * surface them inline as "Type: value" rows — so you can pick "Film Grain"
 * straight from the root without first drilling into LoRA model. */
const searching = computed(() => query.value.trim().length > 0)
const valueMatches = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return [] as { key: string; value: string }[]
  const out: { key: string; value: string }[] = []
  for (const def of FILTERS) {
    if (def.kind !== 'multi') continue // values only exist for value-list filters (incl. single-select)
    for (const value of optionsFor(def.key)) {
      if (value.toLowerCase().includes(q)) out.push({ key: def.key, value })
    }
  }
  return out
})
// Unified navigable root list. `active` indexes into this (keyboard order =
// visual order). Idle → grouped categories. Searching → STILL grouped under the
// section headers (so the project/attribute/metadata context is preserved), each
// section listing its matching category drill-rows THEN its matching values.
type RootRow = { t: 'cat'; def: FilterDef } | { t: 'value'; key: string; value: string }
type SearchRow = RootRow & { navIndex: number }
const searchSections = computed(() => {
  if (!searching.value) return [] as { label: string; rows: SearchRow[] }[]
  let idx = 0
  const out: { label: string; rows: SearchRow[] }[] = []
  for (const g of GROUP_LABELS) {
    const rows: SearchRow[] = []
    for (const def of catsFor(g.key)) rows.push({ t: 'cat', def, navIndex: idx++ })
    for (const v of valueMatches.value)
      if (filterByKey(v.key).group === g.key)
        rows.push({ t: 'value', key: v.key, value: v.value, navIndex: idx++ })
    if (rows.length) out.push({ label: g.label, rows })
  }
  return out
})
const navItems = computed<RootRow[]>(() =>
  searching.value
    ? searchSections.value.flatMap((s) => s.rows)
    : rootNav.value.map((def) => ({ t: 'cat' as const, def })),
)
function navIndexOfCat(def: FilterDef) {
  return navItems.value.findIndex((it) => it.t === 'cat' && it.def.key === def.key)
}

// Typing in the ROOT search returns focus to the root (Linear-style): collapse any
// open submenu so you don't end up with a filtered root list AND a stale flyout.
watch(query, () => {
  active.value = 0
  if (openSub.value) closeSub()
})
watch(subQuery, () => (subActive.value = 0))

/* ── Submenu positioning (mirrors ContextMenu) ───────────────────────────── */
let subTriggerTop = 0
function positionSub(key: string) {
  const row = rootRef.value?.querySelector<HTMLElement>(`[data-cat="${key}"]`)
  const menuRect = rootRef.value?.getBoundingClientRect()
  if (row && menuRect) {
    const r = row.getBoundingClientRect()
    subTriggerTop = r.top
    subPos.value = { left: menuRect.right - SUB_OVERLAP, top: r.top }
  }
}
function clampSub() {
  const el = subRef.value
  const menuRect = rootRef.value?.getBoundingClientRect()
  if (!el || !menuRect) return
  const M = 8
  let left = subPos.value.left
  const flip = left + el.offsetWidth > window.innerWidth - M
  subFlipped.value = flip
  if (flip) left = menuRect.left - el.offsetWidth + SUB_OVERLAP
  // Align the first value row with the parent category row (Linear-style).
  const firstOpt = el.querySelector('button')
  let top = subTriggerTop
  if (firstOpt) top -= firstOpt.getBoundingClientRect().top - el.getBoundingClientRect().top
  top = Math.min(top, window.innerHeight - el.offsetHeight - M)
  subPos.value = { left, top: Math.max(M, top) }
}
function predictFlip() {
  const mr = rootRef.value?.getBoundingClientRect()
  if (!mr) return false
  return mr.right - SUB_OVERLAP + MENU_W > window.innerWidth - 8
}

/* ── Open / close ────────────────────────────────────────────────────────── */
function openSubFor(key: string) {
  if (!hasSub(filterByKey(key))) return
  positionSub(key)
  openSub.value = key
  subQuery.value = ''
  subActive.value = 0
  const idx = navIndexOfCat(filterByKey(key))
  if (idx >= 0) active.value = idx
  nextTick(() => {
    clampSub()
    subSearchRef.value?.focus()
  })
}
function closeSub() {
  openSub.value = null
  subQuery.value = ''
  nextTick(() => rootSearchRef.value?.focus())
}
// Date drill commits a single "Date" chip (range calendar — mirrors the tab). Once
// both ends are picked, replace the date value and return to the root menu.
const fmtDay = (d: NonNullable<DateRange['start']>) =>
  new Date(d.year, d.month - 1, d.day).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
function onDatePicked(range: DateRange) {
  if (!range.start || !range.end) return
  const set = f.appliedFilters['date']
  set?.clear()
  set?.add(`${fmtDay(range.start)} – ${fmtDay(range.end)}`)
  closeSub()
}
function activateCat(def: FilterDef) {
  if (def.kind === 'toggle') activateToggle(def) // Favorited / Previews — toggle, no submenu
  else openSubFor(def.key)
}

function openMenu() {
  if (open.value) return // already open (e.g. opened again via the search's Tab)
  open.value = true
  query.value = ''
  openSub.value = null
  subQuery.value = ''
  active.value = 0
  hoverReady.value = false
  nextTick(() => {
    const b = btnRef.value?.getBoundingClientRect()
    const el = rootRef.value
    if (b && el) {
      const M = 8
      // Left edge anchored to the button; the menu (and its submenu flyout) float
      // to the RIGHT over the canvas, so the dock's chip row + grid stay visible.
      const left = Math.min(b.left, window.innerWidth - el.offsetWidth - M)
      const top = Math.min(b.bottom + 4, window.innerHeight - el.offsetHeight - M)
      pos.value = { left: Math.max(M, left), top: Math.max(M, top) }
    }
    rootSearchRef.value?.focus()
  })
  window.addEventListener('keydown', handleKey, true)
  window.addEventListener('pointerdown', onOutside, true)
  window.addEventListener('pointermove', onFirstPointerMove, true)
  window.addEventListener('resize', close)
}
function close() {
  open.value = false
  openSub.value = null
  clearSubTimer()
  window.removeEventListener('keydown', handleKey, true)
  window.removeEventListener('pointerdown', onOutside, true)
  window.removeEventListener('pointermove', onFirstPointerMove, true)
  window.removeEventListener('resize', close)
}
function toggleOpen() {
  open.value ? close() : openMenu()
}
function onOutside(e: PointerEvent) {
  const t = e.target as Node
  if (btnRef.value?.contains(t) || rootRef.value?.contains(t) || subRef.value?.contains(t)) return
  close()
}
onBeforeUnmount(close)

/* ── Hover-open submenus (mirrors ContextMenu) ───────────────────────────── */
let subTimer: ReturnType<typeof setTimeout> | null = null
function clearSubTimer() {
  if (subTimer) {
    clearTimeout(subTimer)
    subTimer = null
  }
}
// Hover-OPEN only (no active-setting — the highlight follows @mousemove so a
// stale/stationary pointer never hijacks keyboard nav). Gated on `hoverReady`
// so the menu opening UNDER a stationary cursor (keyboard Tab) doesn't fire a
// synthetic mouseenter that auto-opens that row's submenu.
function onCatEnter(def: FilterDef) {
  if (!hoverReady.value) return
  clearSubTimer()
  if (hasSub(def)) {
    if (openSub.value !== def.key)
      subTimer = setTimeout(() => {
        if (openSub.value !== def.key) openSubFor(def.key)
      }, 60)
  } else if (openSub.value) {
    subTimer = setTimeout(() => {
      if (openSub.value) closeSub()
    }, 180)
  }
}
// Search-mode value rows have no submenu of their own — hovering one should
// collapse a category submenu opened from a sibling row (same delayed close as
// hovering a no-sub category). The submenu's own @mouseenter cancels this, so
// heading INTO the flyout doesn't close it.
function onValueEnter() {
  if (!hoverReady.value || !openSub.value) return
  clearSubTimer()
  subTimer = setTimeout(() => {
    if (openSub.value) closeSub()
  }, 180)
}

/* ── Keyboard (window-capture; owns its keys regardless of focus) ─────────── */
function handleKey(e: KeyboardEvent) {
  if (!open.value) return
  const claim = () => {
    e.preventDefault()
    e.stopPropagation()
  }
  if (e.key === 'Escape') {
    claim()
    openSub.value ? closeSub() : close()
    return
  }
  if ((e.metaKey || e.ctrlKey) && e.key === 'Backspace' && f.anyFilterApplied.value) {
    claim()
    f.clearAllFilters()
    return
  }

  if (openSub.value) {
    const vals = subValues.value
    const backKey = subFlipped.value ? 'ArrowRight' : 'ArrowLeft'
    if (e.key === 'ArrowDown') {
      claim()
      if (vals.length) subActive.value = (subActive.value + 1) % vals.length
    } else if (e.key === 'ArrowUp') {
      claim()
      if (vals.length) subActive.value = (subActive.value - 1 + vals.length) % vals.length
    } else if (e.key === 'Enter') {
      claim()
      const v = vals[subActive.value]
      if (v) toggleOption(openSub.value, v) // multi-add — stays open
    } else if (e.key === backKey) {
      claim()
      closeSub()
    } else if (e.key === 'Backspace' && subQuery.value === '') {
      claim()
      closeSub()
    }
    return
  }

  const items = navItems.value
  const openKey = predictFlip() ? 'ArrowLeft' : 'ArrowRight'
  if (e.key === 'ArrowDown') {
    claim()
    if (items.length) active.value = (active.value + 1) % items.length
  } else if (e.key === 'ArrowUp') {
    claim()
    if (items.length) active.value = (active.value - 1 + items.length) % items.length
  } else if (e.key === 'Enter') {
    claim()
    const it = items[active.value]
    if (!it) return
    if (it.t === 'cat') activateCat(it.def)
    else toggleOption(it.key, it.value) // flat value hit — toggle in place, stay open
  } else if (e.key === openKey) {
    const it = items[active.value]
    if (it && it.t === 'cat' && hasSub(it.def)) {
      claim()
      openSubFor(it.def.key)
    }
  }
}

// Let the parent open the menu (DockSearch's Tab shortcut routes through here).
defineExpose({ openMenu })

const triggerClass =
  'relative flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary-background text-muted-foreground transition-colors hover:bg-button-hovered hover:text-base-foreground focus:outline-none'
</script>

<template>
  <Tooltip>
    <TooltipTrigger as-child>
      <button ref="btnRef" type="button" :class="triggerClass" aria-label="Filters" @click="toggleOpen">
        <ListFilter class="size-4" :stroke-width="1.5" />
        <!-- Active-filters dot — base-foreground token (white in dark / black in light). -->
        <span
          v-if="f.anyFilterApplied.value"
          class="absolute right-1 top-1 size-2 rounded-full bg-base-foreground ring-2 ring-secondary-background"
        />
      </button>
    </TooltipTrigger>
    <TooltipContent side="bottom">Filters</TooltipContent>
  </Tooltip>

  <Teleport to="body">
    <div v-if="open">
      <!-- Root menu (sections padded to match the tab SearchBar) -->
      <div
        ref="rootRef"
        class="fixed z-50 flex w-64 flex-col overflow-hidden rounded-lg border border-border-default bg-base-background shadow-[var(--shadow-floating-dark)]"
        :style="{ left: `${pos.left}px`, top: `${pos.top}px` }"
      >
        <div class="flex h-10 items-center gap-2 px-3">
          <Search class="size-4 shrink-0 text-muted-foreground" :stroke-width="1.5" />
          <input
            ref="rootSearchRef"
            v-model="query"
            type="text"
            placeholder="Filter by.."
            class="min-w-0 flex-1 bg-transparent text-sm leading-normal text-base-foreground placeholder:text-muted-foreground focus:outline-none"
          />
        </div>
        <div class="h-px w-full bg-border-subtle" />

        <div class="max-h-[60vh] overflow-y-auto p-1">
          <!-- IDLE: grouped categories with drill-in submenus. -->
          <template v-if="!searching">
            <template v-for="(group, gi) in groups" :key="group.label">
              <div
                class="px-2 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                :class="gi !== 0 ? 'mt-3' : ''"
              >
                {{ group.label }}
              </div>
              <button
                v-for="def in group.cats"
                :key="def.key"
                type="button"
                :data-cat="def.key"
                class="flex h-8 w-full items-center gap-2 rounded-sm px-2 text-left transition-colors"
                :class="navIndexOfCat(def) === active ? 'bg-secondary-background' : ''"
                @mouseenter="onCatEnter(def)"
                @mousemove="hoverReady && (active = navIndexOfCat(def))"
                @click="activateCat(def)"
              >
                <component :is="def.icon" class="size-4 shrink-0 text-muted-foreground" :stroke-width="1.5" />
                <span class="min-w-0 flex-1 truncate text-sm leading-normal text-base-foreground">
                  {{ def.label }}
                </span>
                <span
                  v-if="def.kind !== 'toggle' && appliedCount(def) > 0"
                  class="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-tertiary-background px-1 text-xs tabular-nums text-muted-foreground"
                >
                  {{ appliedCount(def) }}
                </span>
                <Check
                  v-if="def.kind === 'toggle' && toggleApplied(def)"
                  class="size-4 shrink-0 text-base-foreground"
                  :stroke-width="1.5"
                />
                <ChevronRight
                  v-else-if="def.kind !== 'toggle'"
                  class="size-4 shrink-0 text-muted-foreground"
                  :stroke-width="1.5"
                />
              </button>
            </template>
          </template>

          <!-- SEARCHING: same section headers as idle, each listing its matching
               categories (still drillable) THEN matching values (toggle in place),
               so the project/attribute/metadata context isn't lost. -->
          <template v-else>
            <template v-for="(section, si) in searchSections" :key="section.label">
              <div
                class="px-2 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                :class="si !== 0 ? 'mt-3' : ''"
              >
                {{ section.label }}
              </div>
              <template
                v-for="row in section.rows"
                :key="row.t === 'cat' ? `c:${row.def.key}` : `v:${row.key}:${row.value}`"
              >
                <!-- category label match → opens its submenu -->
                <button
                  v-if="row.t === 'cat'"
                  type="button"
                  :data-cat="row.def.key"
                  class="flex h-8 w-full items-center gap-2 rounded-sm px-2 text-left transition-colors"
                  :class="row.navIndex === active ? 'bg-secondary-background' : ''"
                  @mouseenter="onCatEnter(row.def)"
                  @mousemove="hoverReady && (active = row.navIndex)"
                  @click="activateCat(row.def)"
                >
                  <component :is="row.def.icon" class="size-4 shrink-0 text-muted-foreground" :stroke-width="1.5" />
                  <span class="min-w-0 flex-1 truncate text-sm leading-normal text-base-foreground">
                    {{ row.def.label }}
                  </span>
                  <span
                    v-if="row.def.kind !== 'toggle' && appliedCount(row.def) > 0"
                    class="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-tertiary-background px-1 text-xs tabular-nums text-muted-foreground"
                  >
                    {{ appliedCount(row.def) }}
                  </span>
                  <ChevronRight
                    v-else-if="row.def.kind !== 'toggle'"
                    class="size-4 shrink-0 text-muted-foreground"
                    :stroke-width="1.5"
                  />
                </button>
                <!-- value match → toggle directly, no drill needed. Icon-only (the
                     per-category icon stands in for the category, since the section
                     header + drill row already name it). Label values show their
                     color swatch instead of the palette icon. -->
                <button
                  v-else
                  type="button"
                  :title="`${filterByKey(row.key).label}: ${row.value}`"
                  class="flex h-8 w-full items-center gap-2 rounded-sm px-2 text-left transition-colors"
                  :class="row.navIndex === active ? 'bg-secondary-background' : ''"
                  @mouseenter="onValueEnter"
                  @mousemove="hoverReady && (active = row.navIndex)"
                  @click="toggleOption(row.key, row.value)"
                >
                  <span
                    v-if="labelDot(row.key, row.value) !== null"
                    class="size-3.5 shrink-0 rounded-full"
                    :class="labelDot(row.key, row.value) ? '' : 'border border-border-default'"
                    :style="labelDot(row.key, row.value) ? { backgroundColor: labelDot(row.key, row.value)! } : {}"
                  />
                  <component
                    v-else
                    :is="filterByKey(row.key).icon"
                    class="size-4 shrink-0 text-muted-foreground"
                    :stroke-width="1.5"
                  />
                  <span class="min-w-0 flex-1 truncate text-sm leading-normal text-base-foreground">
                    {{ row.value }}
                  </span>
                  <Check
                    v-if="isApplied(row.key, row.value)"
                    class="size-4 shrink-0 text-base-foreground"
                    :stroke-width="1.5"
                  />
                </button>
              </template>
            </template>
            <div v-if="navItems.length === 0" class="px-2 py-1.5 text-sm text-muted-foreground">
              No matches
            </div>
          </template>
        </div>

        <!-- Clear filters (matches the SearchBar footer treatment). -->
        <template v-if="f.anyFilterApplied.value">
          <div class="h-px w-full bg-border-subtle" />
          <button
            type="button"
            class="flex h-10 items-center gap-1.5 self-start px-4 text-sm leading-none text-muted-foreground transition-colors hover:text-base-foreground"
            @click="f.clearAllFilters"
          >
            <KeybindBadge key-label="Ctrl" />
            <KeybindBadge key-label="Backspace" />
            Clear filters
          </button>
        </template>
      </div>

      <!-- Submenu flyout (value list; multi-add → stays open) -->
      <div
        v-if="openSub"
        ref="subRef"
        class="fixed z-50 flex flex-col overflow-hidden rounded-lg border border-border-default bg-base-background shadow-[var(--shadow-floating-dark)]"
        :class="openSub === 'date' ? 'w-auto' : 'w-64'"
        :style="{ left: `${subPos.left}px`, top: `${subPos.top}px` }"
        @mouseenter="clearSubTimer()"
      >
        <!-- Single-select facets (Created by, Visibility) are a short radio list,
             and Date drills straight into the calendar — neither needs a search
             header (the category row already names it). -->
        <template v-if="!subDef?.single && openSub !== 'date'">
          <div class="flex h-10 items-center gap-2 px-3">
            <component :is="subDef?.icon" class="size-4 shrink-0 text-muted-foreground" :stroke-width="1.5" />
            <input
              ref="subSearchRef"
              v-model="subQuery"
              type="text"
              :placeholder="`Select ${subDef?.label.toLowerCase()}..`"
              class="min-w-0 flex-1 bg-transparent text-sm leading-normal text-base-foreground placeholder:text-muted-foreground focus:outline-none"
            />
          </div>
          <div class="h-px w-full bg-border-subtle" />
        </template>

        <!-- Date → the same range calendar as the tab (commits one "Date" chip). -->
        <RangeCalendar v-if="openSub === 'date'" @complete="onDatePicked" />

        <div v-else class="max-h-[60vh] overflow-y-auto p-1">
          <button
            v-for="(value, i) in subValues"
            :key="value"
            type="button"
            :disabled="!!f.filterValueConflict(openSub!, value)"
            :title="f.filterValueConflict(openSub!, value) || undefined"
            class="flex h-8 w-full items-center gap-2 rounded-sm px-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40"
            :class="i === subActive ? 'bg-secondary-background' : ''"
            @mousemove="subActive = i"
            @click="toggleOption(openSub!, value)"
          >
            <span
              v-if="openSub === 'label'"
              class="size-3.5 shrink-0 rounded-full"
              :class="colorLabelByName(value)?.dot ? '' : 'border border-border-default'"
              :style="colorLabelByName(value)?.dot ? { backgroundColor: colorLabelByName(value)!.dot } : {}"
            />
            <span class="min-w-0 flex-1 truncate text-sm leading-normal text-base-foreground">{{ value }}</span>
            <Check
              v-if="isApplied(openSub!, value)"
              class="size-4 shrink-0 text-base-foreground"
              :stroke-width="1.5"
            />
          </button>

          <div v-if="subValues.length === 0" class="px-2 py-1.5 text-sm text-muted-foreground">
            No matching values
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
