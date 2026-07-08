<script setup lang="ts">
import {
  Check,
  CircleAlert,
  ChevronRight,
  Download,
  FileOutput,
  Info,
  Layers,
  Plus,
  Globe,
  Star,
  Blend,
  Tag,
  Trash2,
  Waypoints,
  Workflow,
  ZoomIn,
  type LucideIcon,
} from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { MAX_TAG_LENGTH } from './types'
import { LABEL_SWATCHES } from './labels'
import LabelSwatchGrid from '@/components/panel/LabelSwatchGrid.vue'
import MiddleTruncate from '@/components/ui/MiddleTruncate.vue'
import KeybindBadge from './KeybindBadge.vue'
import { useTabs } from '@/composables/useTabs'
import { useExperiments } from '@/composables/useExperiments'
import type { useGalleryFilters } from '@/composables/useGalleryFilters'

const experiments = useExperiments()

const props = withDefaults(
  defineProps<{
    x: number
    y: number
    multiple: boolean
    /** Gallery state — the tag submenu reads/writes the REAL selection tags. */
    filters: ReturnType<typeof useGalleryFilters>
    variant?: 'context' | 'more'
    /** Details panel/popover currently open → the "Show details" row toggles to
     *  "Hide details". */
    detailsOpen?: boolean
    /** 'below' (default): (x,y) is the menu's TOP-LEFT (cursor / hover-button).
     *  'above': opens upward — used by the selection toolbar's "⋯". With `width`
     *  set (panel mode) (x,y) is the menu's BOTTOM-CENTER; without it, BOTTOM-RIGHT. */
    placement?: 'below' | 'above'
    /** Panel mode: fixed pixel width (matches the selection toolbar). Overrides the
     *  default 232/264 width and centers the menu on `x`. */
    width?: number
  }>(),
  { variant: 'context', detailsOpen: false, placement: 'below' },
)
const f = props.filters
const emit = defineEmits<{ close: []; action: [id: string, target?: string] }>()

/* ── Root menu model ─────────────────────────────────────────────────────── */
type Item = {
  id: string
  label: string
  icon: LucideIcon
  submenu?: 'tags' | 'workflows' | 'colors' | 'projects'
  /** Keyboard shortcut hint shown as a trailing KeybindBadge. */
  key?: string
  /** Destination project rendered after the label (middle-truncated) — used by
   *  "Publish to {project}" on filed drafts. */
  project?: string
}
type Row = Item | 'divider'

const singleRows: Row[] = [
  { id: 'inspect', label: 'Inspect asset', icon: ZoomIn, key: 'Enter' },
  { id: 'details', label: 'Show details', icon: Info, key: 'i' },
  { id: 'favorite', label: 'Favorite', icon: Star },
  { id: 'label', label: 'Label as', icon: Blend, submenu: 'colors' },
  { id: 'tags', label: 'Add tags', icon: Tag, submenu: 'tags' },
  { id: 'publish', label: 'Publish', icon: Globe },
  'divider',
  { id: 'download', label: 'Download', icon: Download },
  'divider',
  { id: 'insert', label: 'Insert into workflow', icon: Waypoints, submenu: 'workflows' },
  { id: 'open', label: 'Open as workflow in new tab', icon: Workflow },
  { id: 'export', label: 'Export workflow', icon: FileOutput },
  'divider',
  { id: 'delete', label: 'Delete asset', icon: Trash2 },
]
const multiRows: Row[] = [
  { id: 'details', label: 'Show details', icon: Info, key: 'i' },
  { id: 'favorite', label: 'Favorite all', icon: Star },
  { id: 'label', label: 'Label all as', icon: Blend, submenu: 'colors' },
  { id: 'tags', label: 'Add tags', icon: Tag, submenu: 'tags' },
  { id: 'publish', label: 'Publish all', icon: Globe },
  'divider',
  { id: 'download', label: 'Download all', icon: Download },
  'divider',
  { id: 'insert', label: 'Insert all into workflow', icon: Waypoints, submenu: 'workflows' },
  { id: 'open', label: 'Open all workflows', icon: Workflow },
  { id: 'export', label: 'Export all workflows', icon: FileOutput },
  'divider',
  { id: 'delete', label: 'Delete all', icon: Trash2 },
]
// Compact menu behind the lightbox details-panel "…" button — the workflow/
// delete actions "left over" from the context menu (Figma 2281:53006).
const moreRows: Row[] = [
  // Publish — private (draft) assets only (gated in activeRows), like the
  // right-click menu. Pinned on top, split from the workflow actions.
  { id: 'publish', label: 'Publish', icon: Globe },
  'divider',
  { id: 'insert', label: 'Insert into workflow', icon: Waypoints, submenu: 'workflows' },
  { id: 'open', label: 'Open workflow', icon: Workflow },
  { id: 'export', label: 'Export workflow', icon: FileOutput },
  'divider',
  { id: 'delete', label: 'Delete asset', icon: Trash2 },
]
// Only offer Publish when the selection actually has a draft to publish.
const hasDraftInSelection = computed(() =>
  f.detailSelectionAssets.value.some((a) => a.status === 'draft'),
)
// The single project the whole selection lives in (null if it spans several, or
// includes unfiled). Drives "Publish to {project}" on filed drafts.
const selectionProject = computed(() => {
  const projs = new Set(f.detailSelectionAssets.value.map((a) => a.project))
  return projs.size === 1 ? [...projs][0]! : null
})
const activeRows = computed<Row[]>(() => {
  const base = props.variant === 'more' ? moreRows : props.multiple ? multiRows : singleRows
  return base
    .filter((r) => {
      if (r === 'divider') return true
      if (r.id === 'favorite') return experiments.favorites // gated behind the experiment
      if (r.id === 'publish') return hasDraftInSelection.value // nothing to publish → hide
      return true
    })
    .map((r) => {
      if (r === 'divider' || r.id !== 'publish') return r
      const prefix = props.multiple ? 'Publish all to' : 'Publish to'
      // Unfiled (My workflows) drafts have no home project → "Publish to ›" drills
      // into the project list to pick one.
      if (f.selectionHasUnfiled.value) return { ...r, label: prefix, submenu: 'projects' as const }
      // Filed drafts all in ONE project → name it: "Publish to {project}". Mixed
      // projects (multi-select) keep the plain "Publish all".
      if (selectionProject.value) return { ...r, label: prefix, project: selectionProject.value }
      return r
    })
})

// "Insert into workflow" submenu targets = the open workflow tabs (everything but
// Media Assets). Derived from the real tab strip so we can flag the ACTIVE one
// ("Current") — the workflow the user is currently in. Shared by the context menu
// and the lightbox "…" menu.
const tabs = useTabs()
const workflowTargets = computed(() =>
  tabs.tabs.value
    .filter((t) => t.kind !== 'media')
    .map((t) => ({ id: t.id, label: t.label, active: t.id === tabs.activeId.value })),
)
// "Publish to ›" destinations = the named projects (no "All projects"/"My
// workflows" — you publish INTO a real project).
const projectTargets = computed(() => f.projectNames)

const query = ref('')
const active = ref(0)
// Hover-activation is only honoured AFTER a real pointer move. Filtering (typing)
// reflows the list, which can fire `mouseenter` on whichever row lands under a
// stationary cursor — that used to hover-open its submenu + steal the active row
// while the user was typing. Disarm on filter/keyboard, re-arm on real movement.
const hoverReady = ref(false)
function onPointerMove() {
  hoverReady.value = true
}

type RenderRow = { divider: true } | { item: Item; navIndex: number }

function buildRender(rows: Row[], q: string): RenderRow[] {
  const out: RenderRow[] = []
  let nav = 0
  for (const r of rows) {
    if (r === 'divider') {
      out.push({ divider: true })
    } else if (!q || r.label.toLowerCase().includes(q)) {
      out.push({ item: r, navIndex: nav++ })
    }
  }
  // Drop leading/trailing/doubled dividers (can appear once filtering removes a group).
  return out.filter((row, i) => {
    if (!('divider' in row)) return true
    const prev = out[i - 1]
    const next = out[i + 1]
    return prev && next && 'item' in prev && 'item' in next
  })
}

const rootRender = computed(() => buildRender(activeRows.value, query.value.trim().toLowerCase()))
const rootItems = computed(() => rootRender.value.filter((r): r is { item: Item; navIndex: number } => 'item' in r).map((r) => r.item))

/* ── Inline label/tag results (flattened drill-in) ───────────────────────────
 * Mirrors the filter menu: typing in the root search surfaces label + tag VALUES
 * directly (not just the action rows), so "Red" lands the Red label without
 * drilling into "Label as". Only labels + tags (not workflows/projects). When the
 * query matches no existing label or tag, offer to create it as BOTH — a label
 * row first, then a tag row. Activating any result applies it and closes (a quick
 * search-and-apply palette; refine colors etc. via the full submenus). */
type ResultRow =
  | { kind: 'labelValue'; label: { id: string; name: string; dot: string } }
  | { kind: 'tagValue'; tag: string }
  | { kind: 'labelCreate'; text: string }
  | { kind: 'tagCreate'; text: string }

const resultRows = computed<ResultRow[]>(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return []
  const raw = query.value.trim()
  const out: ResultRow[] = []
  for (const c of f.displayedLabels.value) {
    if (c.name.toLowerCase().includes(q)) out.push({ kind: 'labelValue', label: c })
  }
  for (const t of f.tags) {
    if (t.toLowerCase().includes(q)) out.push({ kind: 'tagValue', tag: t })
  }
  // No existing label/tag matches → offer to create the query as both (label first).
  if (out.length === 0) {
    out.push({ kind: 'labelCreate', text: raw })
    out.push({ kind: 'tagCreate', text: raw })
  }
  return out
})
// A typed tag name past the cap can't be created (matches the tag submenu).
const resultTagOverLimit = computed(() => query.value.trim().length > MAX_TAG_LENGTH)

// Unified keyboard nav order: filtered action rows first, then the inline results.
type NavEntry = { type: 'action'; item: Item } | { type: 'result'; row: ResultRow }
const navEntries = computed<NavEntry[]>(() => [
  ...rootItems.value.map((item): NavEntry => ({ type: 'action', item })),
  ...resultRows.value.map((row): NavEntry => ({ type: 'result', row })),
])

function activateResult(row: ResultRow) {
  if (row.kind === 'labelValue') f.setColorForSelection(row.label.id)
  else if (row.kind === 'tagValue') f.toggleTagForSelection(row.tag)
  else if (row.kind === 'labelCreate') f.createLabelForSelection(row.text, createColor.value)
  else if (row.kind === 'tagCreate') {
    if (resultTagOverLimit.value) return // over the character cap — can't create
    f.createTagForSelection(row.text)
  }
  emit('close')
}

watch(query, () => {
  active.value = 0
  hoverReady.value = false // typing reflows the list — ignore hover until a real move
  createColorOpen.value = false // close the inline create-label swatch picker
})

/* ── Tag submenu model — wired to the REAL selection tags via `f` ──────────── */
type TagModel = { label: string }
// A tag is "applied" when every selected asset has it; count = assets with it.
const isApplied = (label: string) => f.tagSelectionState(label) === 'all'
const tagCount = (label: string) => f.tagCounts.value[label] ?? 0
const allTagModels = computed<TagModel[]>(() => f.tags.map((label) => ({ label })))

const openSub = ref<null | 'tags' | 'workflows' | 'colors' | 'projects'>(null)
const subPos = ref({ left: 0, top: 0 })
// Whether the submenu actually opened to the LEFT of the parent (collision flip).
// Drives which arrow key opens/closes it so the controls match what's on screen.
const subFlipped = ref(false)
// Workflow submenu matches the parent menu's width (264 context / 232 more); tags
// stays its own width.
const SUB_WIDTH = computed(() => ({
  tags: 240,
  workflows: props.variant === 'more' ? 232 : 264,
  colors: 240,
  projects: props.variant === 'more' ? 232 : 264,
}))
// How far the submenu overlaps its parent's edge. A small overlap keeps the two
// panels visually connected AND bridges the gap so a hover doesn't fall into
// dead space (which would close the submenu) while moving toward it.
const SUB_OVERLAP = 2
function predictFlip(kind: 'tags' | 'workflows' | 'colors' | 'projects') {
  const mr = menuRef.value?.getBoundingClientRect()
  if (!mr) return false
  return mr.right - 4 + SUB_WIDTH.value[kind] > window.innerWidth - 8
}
const tagQuery = ref('')
const subActive = ref(0)

// Workflow submenu search (Figma 2340-52751). Unlike tags there's no "create"
// row — just an empty state when nothing matches.
const workflowQuery = ref('')
const workflowSearchRef = ref<HTMLInputElement | null>(null)
const filteredWorkflows = computed(() => {
  const q = workflowQuery.value.trim().toLowerCase()
  return q
    ? workflowTargets.value.filter((t) => t.label.toLowerCase().includes(q))
    : workflowTargets.value
})
watch(workflowQuery, () => (subActive.value = 0))

// Row order is frozen when the submenu opens so toggling a tag only flips its
// check in place — the applied/unapplied regrouping happens on the next open,
// not jarringly while you're clicking. (Each group holds live tag refs, so the
// checkmark still updates reactively.)
const frozenApplied = ref<TagModel[]>([])
const frozenUnapplied = ref<TagModel[]>([])

const subRender = computed(() => {
  const q = tagQuery.value.trim().toLowerCase()
  const match = (t: TagModel) => !q || t.label.toLowerCase().includes(q)
  const appliedTags = frozenApplied.value.filter(match)
  const unappliedTags = frozenUnapplied.value.filter(match)
  const exact = q && f.tags.some((t) => t.toLowerCase() === q)
  const out: ({ divider: true } | { tag: TagModel; navIndex: number } | { create: string; navIndex: number })[] = []
  let nav = 0
  appliedTags.forEach((t) => out.push({ tag: t, navIndex: nav++ }))
  if (appliedTags.length && unappliedTags.length) out.push({ divider: true })
  unappliedTags.forEach((t) => out.push({ tag: t, navIndex: nav++ }))
  if (q && !exact) out.push({ create: tagQuery.value.trim(), navIndex: nav++ })
  return out
})
const subItems = computed(() =>
  subRender.value.filter(
    (r): r is { tag: TagModel; navIndex: number } | { create: string; navIndex: number } =>
      !('divider' in r),
  ),
)
// A typed tag name past the cap can't be created (Figma 2166-99383).
const tagOverLimit = computed(() => tagQuery.value.trim().length > MAX_TAG_LENGTH)

watch(tagQuery, () => (subActive.value = 0))

/* ── Color-label submenu (single color per asset) ────────────────────────────
 * Searchable, mirroring the tag submenu: "No label" (clear) + the labels in the
 * sidebar's order (custom / alpha / color) so the menu + the 1–N keybinds line
 * up with what's shown on the left. Typing filters by name; a non-matching query
 * exposes a "Add '…' as a label" create row whose leading dot opens a swatch
 * picker (LabelSwatchGrid) to choose the new label's color. Single-choice →
 * picking applies to the selection and dismisses the menu. */
const colorQuery = ref('')
// Color chosen for the create row's new label (swatch grid); default = 1st swatch.
const createColor = ref(LABEL_SWATCHES[0]!)
const createColorOpen = ref(false)
const colorSearchRef = ref<HTMLInputElement | null>(null)

type ColorRow =
  | { none: true; navIndex: number }
  | { label: { id: string; name: string; dot: string }; navIndex: number }
  | { create: string; navIndex: number }

const colorExactMatch = computed(() => {
  const q = colorQuery.value.trim().toLowerCase()
  return q ? f.colorLabels.some((c) => c.name.toLowerCase() === q) : false
})
const colorRender = computed<ColorRow[]>(() => {
  const q = colorQuery.value.trim().toLowerCase()
  const out: ColorRow[] = []
  let nav = 0
  // "No label" (clear) only when not filtering — you wouldn't type to find it.
  if (!q) out.push({ none: true, navIndex: nav++ })
  for (const c of f.displayedLabels.value) {
    if (!q || c.name.toLowerCase().includes(q)) out.push({ label: c, navIndex: nav++ })
  }
  if (q && !colorExactMatch.value) out.push({ create: colorQuery.value.trim(), navIndex: nav++ })
  return out
})

const isColorApplied = (id: string | null) => f.colorSelectionState(id) === 'all'
function selectColor(id: string | null) {
  f.setColorForSelection(id)
  emit('close')
}
function activateColor(row: ColorRow) {
  if ('none' in row) selectColor(null)
  else if ('create' in row) {
    f.createLabelForSelection(row.create, createColor.value) // create + apply
    emit('close')
  } else selectColor(row.label.id)
}

watch(colorQuery, () => {
  subActive.value = 0
  createColorOpen.value = false
})

/* ── Actions ─────────────────────────────────────────────────────────────── */
function selectAction(id: string) {
  emit('action', id)
  emit('close')
}

// Anchor a submenu to the right edge of its parent row (clampSub flips it left
// if it would overflow the viewport). `subTriggerTop` is the trigger row's top —
// clampSub aligns the submenu's FIRST option to it (Linear-style).
let subTriggerTop = 0
function positionSub(rowId: string) {
  const row = menuRef.value?.querySelector<HTMLElement>(`[data-row-id="${rowId}"]`)
  const menuRect = menuRef.value?.getBoundingClientRect()
  if (row && menuRect) {
    const r = row.getBoundingClientRect()
    subTriggerTop = r.top
    subPos.value = { left: menuRect.right - SUB_OVERLAP, top: r.top }
  }
}

function openTagSub() {
  positionSub('tags')
  // Snapshot the GROUPING for the duration this submenu stays open (the check
  // itself stays live via `isApplied`, so toggling flips it in place).
  frozenApplied.value = allTagModels.value.filter((t) => isApplied(t.label))
  frozenUnapplied.value = allTagModels.value.filter((t) => !isApplied(t.label))
  openSub.value = 'tags'
  subActive.value = 0
  tagQuery.value = ''
  // keep the root highlight on the "Add tags" row
  const idx = rootItems.value.findIndex((it) => it.submenu === 'tags')
  if (idx >= 0) active.value = idx
  nextTick(() => {
    clampSub()
    subSearchRef.value?.focus()
  })
}

function openWorkflowSub() {
  positionSub('insert')
  openSub.value = 'workflows'
  subActive.value = 0
  workflowQuery.value = ''
  const idx = rootItems.value.findIndex((it) => it.submenu === 'workflows')
  if (idx >= 0) active.value = idx
  nextTick(() => {
    clampSub()
    workflowSearchRef.value?.focus()
  })
}

function openColorSub() {
  positionSub('label')
  openSub.value = 'colors'
  subActive.value = 0
  colorQuery.value = ''
  createColor.value = LABEL_SWATCHES[0]!
  createColorOpen.value = false
  const idx = rootItems.value.findIndex((it) => it.submenu === 'colors')
  if (idx >= 0) active.value = idx
  nextTick(() => {
    clampSub()
    colorSearchRef.value?.focus()
  })
}

function openProjectSub() {
  positionSub('publish')
  openSub.value = 'projects'
  subActive.value = 0
  const idx = rootItems.value.findIndex((it) => it.submenu === 'projects')
  if (idx >= 0) active.value = idx
  nextTick(() => {
    clampSub()
    menuRef.value?.focus() // no search box — keep keys on the menu
  })
}

function openSubFor(item: Item) {
  if (item.submenu === 'tags') openTagSub()
  else if (item.submenu === 'workflows') openWorkflowSub()
  else if (item.submenu === 'colors') openColorSub()
  else if (item.submenu === 'projects') openProjectSub()
}

// Picking a target fires the insert action with the chosen workflow's TAB ID, so
// the host can route it → navigate to that workflow + add Load Image node(s).
function selectWorkflow(tabId: string) {
  emit('action', 'insert', tabId)
  emit('close')
}
// "Publish to ›" → publish the selection INTO the chosen project (the host shows
// the confirm, then files + publishes). Target = the project name.
function selectProjectTarget(name: string) {
  emit('action', 'publish', name)
  emit('close')
}

function closeSub() {
  openSub.value = null
  nextTick(() => searchRef.value?.focus())
}

/* ── Hover-open submenus ─────────────────────────────────────────────────── */
// Submenus open on hover (with a short intent delay) in addition to click/
// keyboard. A grace timer means crossing sibling rows on the way to an already-
// open submenu doesn't slam it shut; entering the submenu cancels the timer.
let subTimer: ReturnType<typeof setTimeout> | null = null
function clearSubTimer() {
  if (subTimer) {
    clearTimeout(subTimer)
    subTimer = null
  }
}
// Hover-OPEN only — the highlight follows @mousemove (not @mouseenter) so a
// stale/stationary pointer doesn't hijack keyboard navigation.
function onRowEnter(item: Item) {
  if (!hoverReady.value) return // stationary cursor after a filter/keypress — not a real hover
  clearSubTimer()
  if (item.submenu) {
    if (openSub.value !== item.submenu)
      subTimer = setTimeout(() => {
        if (openSub.value !== item.submenu) openSubFor(item)
      }, 60)
  } else if (openSub.value) {
    subTimer = setTimeout(() => {
      if (openSub.value) closeSub()
    }, 180)
  }
}

function activateSub(item: { tag?: TagModel; create?: string }) {
  if (item.create !== undefined) {
    if (tagOverLimit.value) return // over the character cap — can't create
    f.createTagForSelection(item.create) // registers it + applies to the selection
    frozenApplied.value.push({ label: item.create }) // show it in place without regrouping
    tagQuery.value = ''
  } else if (item.tag) {
    f.toggleTagForSelection(item.tag.label) // mutates the real asset tags (persists)
  }
  subActive.value = Math.min(subActive.value, Math.max(0, subItems.value.length - 1))
}

/* ── Keyboard ────────────────────────────────────────────────────────────── */
// Bound to `window` in the CAPTURE phase while the menu is open (see onMounted),
// so the menu owns its keys regardless of where DOM focus actually sits. This is
// what stops arrow keys from leaking to host shortcuts — e.g. the lightbox's
// ←/→ image-step and Esc-to-close, or activating the still-focused "…"/favorite
// button with Enter — when focus didn't land inside the menu.
function handleKey(e: KeyboardEvent) {
  // Only CLAIM keys the menu actually consumes; everything else (printable text)
  // must pass through to the focused search input. In the bare `more` menu there
  // is no text input at the root, so Space is claimed too (else it would activate
  // the underlying focused button) — but not while a submenu's search is open.
  const NAV = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape']
  const owns = NAV.includes(e.key) || (props.variant === 'more' && !openSub.value && e.key === ' ')
  if (!owns) return
  e.preventDefault()
  e.stopPropagation()
  hoverReady.value = false // keyboard nav owns the highlight until the mouse moves again
  if (openSub.value) {
    const len =
      openSub.value === 'workflows'
        ? filteredWorkflows.value.length
        : openSub.value === 'projects'
          ? projectTargets.value.length
          : openSub.value === 'colors'
            ? colorRender.value.length
            : subItems.value.length
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (len) subActive.value = (subActive.value + 1) % len
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (len) subActive.value = (subActive.value - 1 + len) % len
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (openSub.value === 'workflows') {
        if (filteredWorkflows.value[subActive.value])
          selectWorkflow(filteredWorkflows.value[subActive.value]!.id)
      } else if (openSub.value === 'projects') {
        if (projectTargets.value[subActive.value])
          selectProjectTarget(projectTargets.value[subActive.value]!)
      } else if (openSub.value === 'colors') {
        const row = colorRender.value[subActive.value]
        if (row) activateColor(row)
      } else if (subItems.value[subActive.value]) {
        activateSub(subItems.value[subActive.value]!)
      }
    } else if (e.key === 'Escape') {
      e.preventDefault()
      closeSub()
    } else if (e.key === (subFlipped.value ? 'ArrowRight' : 'ArrowLeft')) {
      // "Back" key points toward the parent — flips when the submenu opened left.
      e.preventDefault()
      closeSub()
    }
    return
  }
  const items = navEntries.value
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    if (items.length) active.value = (active.value + 1) % items.length
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    if (items.length) active.value = (active.value - 1 + items.length) % items.length
  } else if (e.key === 'Enter') {
    e.preventDefault()
    const entry = items[active.value]
    if (!entry) return
    if (entry.type === 'result') activateResult(entry.row)
    else if (entry.item.submenu) openSubFor(entry.item)
    else selectAction(entry.item.id)
  } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    // Open with the arrow pointing toward where the submenu will appear (flips
    // to ArrowLeft when it would collide with the right edge).
    const entry = items[active.value]
    if (entry?.type === 'action' && entry.item.submenu) {
      const openKey = predictFlip(entry.item.submenu) ? 'ArrowLeft' : 'ArrowRight'
      if (e.key === openKey) {
        e.preventDefault()
        openSubFor(entry.item)
      }
    }
  } else if (e.key === 'Escape') {
    e.preventDefault()
    emit('close')
  }
}

/* ── Positioning / lifecycle ─────────────────────────────────────────────── */
const menuRef = ref<HTMLElement | null>(null)
const subRef = ref<HTMLElement | null>(null)
const searchRef = ref<HTMLInputElement | null>(null)
const subSearchRef = ref<HTMLInputElement | null>(null)
const pos = ref({ left: props.x, top: props.y })

function clampSub() {
  const el = subRef.value
  const menuRect = menuRef.value?.getBoundingClientRect()
  if (!el || !menuRect) return
  const M = 8
  let left = subPos.value.left
  const flip = left + el.offsetWidth > window.innerWidth - M
  subFlipped.value = flip
  if (flip) left = menuRect.left - el.offsetWidth + SUB_OVERLAP // flip left
  // Align the submenu's first option row with the parent trigger row (Linear-
  // style): offset up by the first button's distance from the submenu's top
  // (past the search box + divider).
  const firstOpt = el.querySelector('button')
  let top = subTriggerTop
  if (firstOpt) top -= firstOpt.getBoundingClientRect().top - el.getBoundingClientRect().top
  top = Math.min(top, window.innerHeight - el.offsetHeight - M)
  subPos.value = { left, top: Math.max(M, top) }
}

onMounted(async () => {
  // Focus the search box (context variant) or the menu itself (more variant)
  // so arrow-key navigation works without a focused input.
  if (searchRef.value) searchRef.value.focus()
  else menuRef.value?.focus()
  await nextTick()
  const el = menuRef.value
  if (el) {
    const M = 8
    if (props.placement === 'above') {
      // Opens upward above the bottom-pinned selection toolbar. Panel mode (width
      // set): x is the CENTER. Otherwise x is the anchor's right edge.
      const w = el.offsetWidth
      const rawLeft = props.width ? props.x - w / 2 : props.x - w
      pos.value = {
        left: Math.max(M, Math.min(rawLeft, window.innerWidth - w - M)),
        top: Math.max(M, props.y - el.offsetHeight),
      }
    } else {
      pos.value = {
        left: Math.min(props.x, window.innerWidth - el.offsetWidth - M),
        top: Math.min(props.y, window.innerHeight - el.offsetHeight - M),
      }
    }
  }
  // Capture-phase so the menu sees keys before any host window listener (the
  // lightbox's ←/→/Esc, the gallery's Space/Enter-inspect) and regardless of
  // where DOM focus actually is.
  window.addEventListener('keydown', handleKey, true)
  window.addEventListener('pointerdown', onOutside, true)
  window.addEventListener('pointermove', onPointerMove, true)
  window.addEventListener('resize', onClose)
  window.addEventListener('scroll', onClose, true)
})
onBeforeUnmount(() => {
  clearSubTimer()
  window.removeEventListener('keydown', handleKey, true)
  window.removeEventListener('pointerdown', onOutside, true)
  window.removeEventListener('pointermove', onPointerMove, true)
  window.removeEventListener('resize', onClose)
  window.removeEventListener('scroll', onClose, true)
})

function onClose() {
  emit('close')
}
function onOutside(e: PointerEvent) {
  const t = e.target as HTMLElement
  if (menuRef.value?.contains(t) || subRef.value?.contains(t)) return
  // The "more" trigger owns its own toggle (open→close) — don't let this close
  // fire first on its pointerdown, or the trailing click would just reopen.
  if (t.closest?.('[data-asset-menu-trigger]')) return
  emit('close')
}
</script>

<template>
  <!-- Root menu (Figma 1843:117261). Linear-style nav via the window-capture
       keydown listener (handleKey), so it works regardless of DOM focus. -->
  <div
    ref="menuRef"
    tabindex="-1"
    class="fixed z-50 flex flex-col items-start overflow-visible rounded-lg border border-border-default bg-base-background p-1 shadow-[0px_2px_12px_0px_rgba(0,0,0,0.6)] focus:outline-none"
    :class="width ? '' : variant === 'more' ? 'w-[232px]' : 'w-[264px]'"
    :style="{ left: `${pos.left}px`, top: `${pos.top}px`, ...(width ? { width: `${width}px` } : {}) }"
    @contextmenu.prevent  >
    <template v-if="variant !== 'more'">
      <div class="w-full px-2">
        <input
          ref="searchRef"
          v-model="query"
          type="text"
          placeholder="Search actions..."
          class="h-8 w-full min-w-0 bg-transparent text-sm leading-normal text-base-foreground placeholder:text-muted-foreground focus:outline-none"
        />
      </div>
      <div class="my-1 h-px w-full shrink-0 bg-border-subtle" />
    </template>

    <template v-for="(row, i) in rootRender" :key="'divider' in row ? `d${i}` : row.item.id">
      <div v-if="'divider' in row" class="my-1 h-px w-full shrink-0 bg-border-subtle" />
      <button
        v-else
        type="button"
        :data-row-id="row.item.id"
        class="flex h-8 w-full shrink-0 items-center gap-2 rounded-sm p-2 text-left transition-colors focus:outline-none"
        :class="row.navIndex === active ? 'bg-secondary-background' : ''"
        @mouseenter="onRowEnter(row.item)"
        @mousemove="active = row.navIndex"
        @click="row.item.submenu ? openSubFor(row.item) : selectAction(row.item.id)"
      >
        <component :is="row.item.icon" class="size-4 shrink-0 text-muted-foreground" :stroke-width="1.5" />
        <!-- "Publish to {project}": the prefix is fixed; the project name middle-
             truncates so a long name keeps its tail. -->
        <span
          v-if="row.item.project"
          class="flex min-w-0 flex-1 items-center gap-1 text-sm leading-normal text-base-foreground"
        >
          <span class="shrink-0">{{ row.item.label }}</span>
          <MiddleTruncate :text="row.item.project" class="min-w-0 flex-1" />
        </span>
        <span v-else class="min-w-0 flex-1 truncate text-sm leading-normal text-base-foreground">{{
          row.item.id === 'details' && detailsOpen ? 'Hide details' : row.item.label
        }}</span>
        <KeybindBadge v-if="row.item.key" :key-label="row.item.key" class="shrink-0" />
        <ChevronRight v-if="row.item.submenu" class="size-4 shrink-0 text-muted-foreground" :stroke-width="1.5" />
      </button>
    </template>

    <!-- Inline label/tag results (flattened drill-in): label + tag value matches,
         or "Add … as a label / tag" create rows when nothing matches. navIndex
         continues after the action rows so arrow-key nav flows straight through. -->
    <template v-if="resultRows.length">
      <div v-if="rootItems.length" class="my-1 h-px w-full shrink-0 bg-border-subtle" />
      <template
        v-for="(row, j) in resultRows"
        :key="row.kind + '-' + ('label' in row ? row.label.id : 'tag' in row ? row.tag : row.text)"
      >
        <!-- Create-label row — mirrors the "Label as" submenu's create row: a
             clickable swatch dot (opens the color picker) + a trailing Plus. -->
        <div v-if="row.kind === 'labelCreate'" class="relative w-full">
          <button
            type="button"
            class="flex h-8 w-full shrink-0 items-center gap-2 rounded-sm p-2 text-left transition-colors focus:outline-none"
            :class="rootItems.length + j === active ? 'bg-secondary-background' : ''"
            @mousemove="active = rootItems.length + j"
            @click="activateResult(row)"
          >
            <span
              class="size-3.5 shrink-0 cursor-pointer rounded-full ring-1 ring-inset ring-black/20 transition-transform hover:scale-110"
              :style="{ backgroundColor: createColor }"
              role="button"
              aria-label="Choose label color"
              @click.stop="createColorOpen = !createColorOpen"
            />
            <span class="min-w-0 flex-1 truncate text-sm leading-normal text-base-foreground">Label as “{{ row.text }}”</span>
            <Plus class="size-4 shrink-0 text-muted-foreground" :stroke-width="1.5" />
          </button>
          <!-- Swatch picker popover (6 presets), anchored under the dot. -->
          <div
            v-if="createColorOpen"
            class="absolute left-0 top-full z-50 mt-1 rounded-lg border border-border-default bg-base-background shadow-[0px_2px_12px_0px_rgba(0,0,0,0.6)]"
          >
            <LabelSwatchGrid :current="createColor" @select="createColor = $event; createColorOpen = false" />
          </div>
        </div>

        <button
          v-else
          type="button"
          :disabled="row.kind === 'tagCreate' && resultTagOverLimit"
          class="flex h-8 w-full shrink-0 items-center gap-2 rounded-sm p-2 text-left transition-colors focus:outline-none disabled:cursor-not-allowed disabled:opacity-40"
          :class="rootItems.length + j === active ? 'bg-secondary-background' : ''"
          @mousemove="active = rootItems.length + j"
          @click="activateResult(row)"
        >
          <!-- Label value: color dot + name + applied check. -->
          <template v-if="row.kind === 'labelValue'">
            <span class="size-3.5 shrink-0 rounded-full" :style="{ backgroundColor: row.label.dot }" />
            <span class="min-w-0 flex-1 truncate text-sm leading-normal text-base-foreground">{{ row.label.name }}</span>
            <Check v-if="isColorApplied(row.label.id)" class="size-4 shrink-0 text-base-foreground" :stroke-width="1.5" />
          </template>
          <!-- Tag value: tag icon + name + asset count + applied check. -->
          <template v-else-if="row.kind === 'tagValue'">
            <Tag class="size-4 shrink-0 text-muted-foreground" :stroke-width="1.5" />
            <span class="min-w-0 flex-1 truncate text-sm leading-normal text-base-foreground">{{ row.tag }}</span>
            <span v-if="tagCount(row.tag)" class="shrink-0 text-sm leading-normal text-muted-foreground">
              {{ tagCount(row.tag) }} {{ tagCount(row.tag) === 1 ? 'asset' : 'assets' }}
            </span>
            <Check v-if="isApplied(row.tag)" class="size-4 shrink-0 text-base-foreground" :stroke-width="1.5" />
          </template>
          <!-- Create-tag row — Plus + label, matching the tag submenu. -->
          <template v-else>
            <Plus class="size-4 shrink-0 text-muted-foreground" :stroke-width="1.5" />
            <span class="min-w-0 flex-1 truncate text-sm leading-normal text-base-foreground">Tag as “{{ row.text }}”</span>
          </template>
        </button>
      </template>
    </template>

    <div v-if="navEntries.length === 0" class="px-2 py-1 text-sm text-muted-foreground">No actions</div>
  </div>

  <!-- Tag submenu (Figma 1718:15505) -->
  <div
    v-if="openSub === 'tags'"
    ref="subRef"
    class="fixed z-50 flex w-[240px] flex-col items-start gap-1 overflow-hidden rounded-lg border border-border-default bg-base-background p-1 shadow-[0px_2px_12px_0px_rgba(0,0,0,0.6)]"
    :style="{ left: `${subPos.left}px`, top: `${subPos.top}px` }"
    @mouseenter="clearSubTimer()"  >
    <div class="w-full px-2">
      <input
        ref="subSearchRef"
        v-model="tagQuery"
        type="text"
        placeholder="Search or create a new tag.."
        class="h-8 w-full min-w-0 bg-transparent text-sm leading-normal text-base-foreground placeholder:text-muted-foreground focus:outline-none"
      />
    </div>
    <div class="h-px w-full shrink-0 bg-border-subtle" />

    <template v-for="(row, i) in subRender" :key="'divider' in row ? `sd${i}` : row.navIndex">
      <div v-if="'divider' in row" class="h-px w-full shrink-0 bg-border-subtle" />

      <!-- Create-new-tag row (disabled + dimmed past the cap, Figma 2166-99383) -->
      <template v-else-if="'create' in row">
        <button
          type="button"
          :disabled="tagOverLimit"
          class="flex h-8 w-full shrink-0 items-center gap-2 rounded-sm p-2 text-left transition-colors focus:outline-none disabled:cursor-not-allowed disabled:opacity-40"
          :class="row.navIndex === subActive && !tagOverLimit ? 'bg-secondary-background' : ''"
          @mousemove="subActive = row.navIndex"
          @click="activateSub(row)"
        >
          <Plus class="size-4 shrink-0 text-muted-foreground" :stroke-width="1.5" />
          <span class="min-w-0 flex-1 truncate text-sm leading-normal text-base-foreground">Tag as “{{ row.create }}”</span>
        </button>
        <div
          v-if="tagOverLimit"
          class="flex shrink-0 items-center gap-2 p-2 text-sm leading-normal text-amber-500"
        >
          <CircleAlert class="size-4 shrink-0" :stroke-width="1.5" />
          Max character limit reached
        </div>
      </template>

      <!-- Tag row -->
      <button
        v-else
        type="button"
        class="flex h-8 w-full shrink-0 items-center gap-2 rounded-sm p-2 text-left transition-colors focus:outline-none"
        :class="row.navIndex === subActive ? 'bg-secondary-background' : ''"
        @mousemove="subActive = row.navIndex"
        @click="activateSub(row)"
      >
        <Tag class="size-4 shrink-0 text-muted-foreground" :stroke-width="1.5" />
        <span class="min-w-0 flex-1 truncate text-sm leading-normal text-base-foreground">{{ row.tag.label }}</span>
        <span v-if="tagCount(row.tag.label)" class="shrink-0 text-sm leading-normal text-muted-foreground">
          {{ tagCount(row.tag.label) }} {{ tagCount(row.tag.label) === 1 ? 'asset' : 'assets' }}
        </span>
        <Check v-if="isApplied(row.tag.label)" class="size-4 shrink-0 text-base-foreground" :stroke-width="1.5" />
      </button>
    </template>
  </div>

  <!-- "Insert into workflow" submenu: the open workflow tabs (Figma 2281:53006).
       Width matches the parent menu. -->
  <div
    v-if="openSub === 'workflows'"
    ref="subRef"
    class="fixed z-50 flex flex-col items-start gap-1 overflow-hidden rounded-lg border border-border-default bg-base-background p-1 shadow-[0px_2px_12px_0px_rgba(0,0,0,0.6)]"
    :style="{ left: `${subPos.left}px`, top: `${subPos.top}px`, width: `${SUB_WIDTH.workflows}px` }"
    @mouseenter="clearSubTimer()"  >
    <div class="w-full px-2">
      <input
        ref="workflowSearchRef"
        v-model="workflowQuery"
        type="text"
        placeholder="Search open workflows..."
        class="h-8 w-full min-w-0 bg-transparent text-sm leading-normal text-base-foreground placeholder:text-muted-foreground focus:outline-none"
      />
    </div>
    <div class="h-px w-full shrink-0 bg-border-subtle" />

    <button
      v-for="(t, i) in filteredWorkflows"
      :key="i"
      type="button"
      class="flex h-8 w-full shrink-0 items-center gap-2 rounded-sm p-2 text-left transition-colors focus:outline-none"
      :class="i === subActive ? 'bg-secondary-background' : ''"
      @mousemove="subActive = i"
      @click="selectWorkflow(t.id)"
    >
      <span class="min-w-0 flex-1 truncate text-sm leading-normal text-base-foreground">{{ t.label }}</span>
      <!-- Dot marks the workflow the user is currently in (still selectable). -->
      <span
        v-if="t.active"
        class="size-2 shrink-0 rounded-full bg-azure-600"
        title="Current workflow"
        aria-label="Current workflow"
      />
    </button>

    <!-- Empty state — no "create" affordance (you can't add a workflow). -->
    <div v-if="filteredWorkflows.length === 0" class="px-2 py-1.5 text-sm text-muted-foreground">
      No matching workflows
    </div>
  </div>

  <!-- "Publish to ›" submenu — pick a project to file + publish the unfiled
       (My workflows) selection into. Short fixed list, no search. -->
  <div
    v-if="openSub === 'projects'"
    ref="subRef"
    class="fixed z-50 flex flex-col items-start gap-1 overflow-hidden rounded-lg border border-border-default bg-base-background p-1 shadow-[0px_2px_12px_0px_rgba(0,0,0,0.6)]"
    :style="{ left: `${subPos.left}px`, top: `${subPos.top}px`, width: `${SUB_WIDTH.projects}px` }"
    @mouseenter="clearSubTimer()"
  >
    <button
      v-for="(p, i) in projectTargets"
      :key="p"
      type="button"
      class="flex h-8 w-full shrink-0 items-center gap-2 rounded-sm p-2 text-left transition-colors focus:outline-none"
      :class="i === subActive ? 'bg-secondary-background' : ''"
      @mousemove="subActive = i"
      @click="selectProjectTarget(p)"
    >
      <Layers class="size-4 shrink-0 text-muted-foreground" :stroke-width="1.5" />
      <span class="min-w-0 flex-1 truncate text-sm leading-normal text-base-foreground">{{ p }}</span>
    </button>
  </div>

  <!-- Color-label submenu — searchable (mirrors the tag submenu). "No label"
       (clear) + the labels in sidebar order; typing filters by name and, with no
       exact match, surfaces a create row whose dot opens a swatch picker. -->
  <div
    v-if="openSub === 'colors'"
    ref="subRef"
    class="fixed z-50 flex w-[240px] flex-col items-start gap-1 overflow-visible rounded-lg border border-border-default bg-base-background p-1 shadow-[0px_2px_12px_0px_rgba(0,0,0,0.6)]"
    :style="{ left: `${subPos.left}px`, top: `${subPos.top}px` }"
    @mouseenter="clearSubTimer()"
  >
    <div class="w-full px-2">
      <input
        ref="colorSearchRef"
        v-model="colorQuery"
        type="text"
        placeholder="Search or create a new label.."
        class="h-8 w-full min-w-0 bg-transparent text-sm leading-normal text-base-foreground placeholder:text-muted-foreground focus:outline-none"
      />
    </div>
    <div class="h-px w-full shrink-0 bg-border-subtle" />

    <template v-for="row in colorRender" :key="'none' in row ? 'none' : 'create' in row ? 'create' : row.label.id">
      <!-- Create-new-label row: search text doubles as the name; leading dot opens
           the swatch picker to choose the color. -->
      <div v-if="'create' in row" class="relative w-full">
        <button
          type="button"
          class="flex h-8 w-full shrink-0 items-center gap-2 rounded-sm p-2 text-left transition-colors focus:outline-none"
          :class="row.navIndex === subActive ? 'bg-secondary-background' : ''"
          @mousemove="subActive = row.navIndex"
          @click="activateColor(row)"
        >
          <!-- Color dot — click opens the swatch grid (stops the create click). -->
          <span
            class="size-3.5 shrink-0 cursor-pointer rounded-full ring-1 ring-inset ring-black/20 transition-transform hover:scale-110"
            :style="{ backgroundColor: createColor }"
            role="button"
            aria-label="Choose label color"
            @click.stop="createColorOpen = !createColorOpen"
          />
          <span class="min-w-0 flex-1 truncate text-sm leading-normal text-base-foreground">Label as “{{ row.create }}”</span>
          <Plus class="size-4 shrink-0 text-muted-foreground" :stroke-width="1.5" />
        </button>

        <!-- Swatch picker popover (6 presets), anchored under the dot. -->
        <div
          v-if="createColorOpen"
          class="absolute left-0 top-full z-50 mt-1 rounded-lg border border-border-default bg-base-background shadow-[0px_2px_12px_0px_rgba(0,0,0,0.6)]"
        >
          <LabelSwatchGrid :current="createColor" @select="createColor = $event; createColorOpen = false" />
        </div>
      </div>

      <!-- "No label" (clear) + existing label rows. -->
      <button
        v-else
        type="button"
        class="flex h-8 w-full shrink-0 items-center gap-2 rounded-sm p-2 text-left transition-colors focus:outline-none"
        :class="row.navIndex === subActive ? 'bg-secondary-background' : ''"
        @mousemove="subActive = row.navIndex"
        @click="activateColor(row)"
      >
        <template v-if="'none' in row">
          <span class="size-3.5 shrink-0 rounded-full border border-border-default" />
          <span class="min-w-0 flex-1 truncate text-sm leading-normal text-base-foreground">No label</span>
          <Check v-if="isColorApplied(null)" class="size-4 shrink-0 text-base-foreground" :stroke-width="1.5" />
        </template>
        <template v-else>
          <span class="size-3.5 shrink-0 rounded-full" :style="{ backgroundColor: row.label.dot }" />
          <span class="min-w-0 flex-1 truncate text-sm leading-normal text-base-foreground">{{ row.label.name }}</span>
          <!-- Digit shortcut only when unfiltered (1..N map to the sidebar order). -->
          <KeybindBadge v-if="!colorQuery.trim()" :key-label="String(row.navIndex)" class="shrink-0" />
          <!-- Fixed-width check slot: reserved even when unapplied so the keybind
               badge column stays aligned across rows (Figma checks sit rightmost). -->
          <span class="flex size-4 shrink-0 items-center justify-center">
            <Check v-if="isColorApplied(row.label.id)" class="size-4 text-base-foreground" :stroke-width="1.5" />
          </span>
        </template>
      </button>
    </template>
  </div>
</template>
