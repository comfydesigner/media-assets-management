import { computed, reactive, ref, watch } from 'vue'
import {
  BASE_ASSETS,
  EXTRA_ASSETS,
  MEDIA_JOB_ASSETS,
  PREVIEW_ASSETS,
  dimsForAspect,
  generateNames,
  randomAspect,
} from '@/components/gallery/data'
import {
  ALL_TAGS,
  BROWSE_SIZE_BREAKPOINTS,
  CATEGORY_LABELS,
  DEFAULT_SIZE_STEP,
  SIZE_BREAKPOINTS,
  type Category,
  type GalleryLayout,
  type MediaType,
  type SortOrder,
  type ViewOptions,
} from '@/components/gallery/types'
import { MOCK_FILTER_KEYS } from '@/components/gallery/filters'
import { COLOR_LABELS, LABEL_NONE, LABEL_SWATCHES, colorLabelById, newLabelId } from '@/components/gallery/labels'
import { useExperiments } from '@/composables/useExperiments'

/** Maps an asset's `mediaType` to the "Media type" filter option label. */
const MEDIA_LABELS: Record<MediaType, string> = {
  image: 'Image',
  video: 'Video',
  audio: 'Audio',
  '3d': '3D model',
}

/**
 * Single source of truth for category + tag filtering, sort, and view options.
 *
 * Modifier semantics on tag click:
 *   - plain         → single-select (replace)
 *   - Cmd/Ctrl      → toggle the clicked tag (additive)
 *   - Shift         → range-select from the anchor (last single/toggle-click) to the clicked tag
 *
 * Category click clears any tag selection, per spec.
 *
 * SINGLETON: the gallery tab and the workflow dock both call this and must share
 * ONE state — drilling/filtering/searching in the dock is reflected when you open
 * or switch to the Media Assets tab (and vice versa). Only one surface is mounted
 * at a time, so a shared instance is safe.
 */
/** The "unfiled" bucket: personal workflows not attributed to any project,
 *  private to the current user. A peer of "All projects" in the project switcher,
 *  NOT a project itself — so "All projects" deliberately excludes it. */
export const MY_WORKFLOWS = 'My Workflows'
/** Meta-scope: every FILED asset (all named projects), excludes My workflows. */
export const ALL_PROJECTS = 'All projects'

let sharedFilters: ReturnType<typeof createGalleryFilters> | null = null
export function useGalleryFilters() {
  return (sharedFilters ??= createGalleryFilters())
}
function createGalleryFilters() {
  const activeCategory = ref<Category>('all')
  const selectedTags = reactive(new Set<string>())
  /** Anchor for Shift-range select. Set on every non-Shift tag click. */
  const tagAnchor = ref<string | null>(null)
  // How multiple applied tags combine is now an experiment (see useExperiments):
  //   match all (default) → intersection (asset must have EVERY tag) · the
  //   "drill into a subset" behavior; match any → union (at least one).
  // Controlled from the "Future options" menu in the top bar.
  const experiments = useExperiments()

  /** Reactive tag list, so tags can be added at runtime (the + button). */
  const tags = reactive<string[]>([...ALL_TAGS])
  /** Count per tag, DERIVED from the live asset pool (excluding hidden previews)
   *  so the sidebar number always matches what clicking the tag actually shows —
   *  no hardcoded baseline to drift out of sync with the data. Every tag in
   *  `tags` is present, so new / 0-asset tags read 0. */
  const tagCounts = computed<Record<string, number>>(() => {
    const counts: Record<string, number> = {}
    for (const t of tags) counts[t] = 0
    for (const a of assets) {
      if (a.preview) continue
      for (const t of a.tags) if (t in counts) counts[t]++
    }
    return counts
  })
  /** Per-tag counts within the CURRENTLY-SCOPED project (sidebar facet). "All
   *  projects" = every asset. Drives the sidebar counts AND which tags show —
   *  only tags actually applied within the project appear (no 0-count rows).
   *  (The global `tagCounts` above still backs the tag-apply menus.) */
  const projectTagCounts = computed<Record<string, number>>(() => {
    const counts: Record<string, number> = {}
    for (const t of tags) counts[t] = 0
    const all = selectedProject.value === ALL_PROJECTS
    for (const a of assets) {
      if (a.preview) continue
      // "All projects" counts only filed assets (excludes My workflows); a named
      // scope counts only its own.
      if (all ? a.project === MY_WORKFLOWS : a.project !== selectedProject.value) continue
      for (const t of a.tags) if (t in counts) counts[t]++
    }
    return counts
  })

  /**
   * Tag sort mode. 'custom' = the manual (drag) order, default. 'alpha' = a
   * non-destructive A→Z view (doesn't mutate `tags`, so switching back to
   * Custom restores the manual order). Drag-reorder is only enabled in custom.
   */
  const tagSort = ref<'custom' | 'alpha'>('custom')
  const displayedTags = computed(() => {
    // Only tags applied to assets in the current project scope (no 0-count rows).
    const applied = tags.filter((t) => projectTagCounts.value[t] > 0)
    return tagSort.value === 'alpha' ? [...applied].sort((a, b) => a.localeCompare(b)) : applied
  })
  function setTagSort(mode: 'custom' | 'alpha') {
    tagSort.value = mode
  }
  function addTag(name: string) {
    const t = name.trim()
    if (!t || tags.includes(t)) return
    tags.unshift(t) // new tag appears at the top, right under the add-input
  }

  function renameTag(oldName: string, newName: string) {
    const t = newName.trim()
    const i = tags.indexOf(oldName)
    if (!t || i < 0 || t === oldName || tags.includes(t)) return
    tags[i] = t
    if (selectedTags.has(oldName)) {
      selectedTags.delete(oldName)
      selectedTags.add(t)
    }
    if (tagAnchor.value === oldName) tagAnchor.value = t
    assets.forEach((a) => {
      if (a.tags.includes(oldName)) a.tags = a.tags.map((x) => (x === oldName ? t : x))
    })
  }

  /** Delete every currently-selected tag (multi-select context action). */
  function deleteSelectedTags() {
    for (const name of [...selectedTags]) deleteTag(name)
  }

  /** Drag-to-reorder a tag. `from`/`to` index into the DISPLAYED (filtered) list,
   *  so map them back to the full `tags` array by name — reordering stays correct
   *  even when some tags are hidden (0-count in the current project). */
  function moveTag(from: number, to: number) {
    const view = displayedTags.value
    const fromName = view[from]
    const toName = view[to]
    if (!fromName || !toName || fromName === toName) return
    const fi = tags.indexOf(fromName)
    const ti = tags.indexOf(toName)
    if (fi < 0 || ti < 0) return
    const [item] = tags.splice(fi, 1)
    tags.splice(ti, 0, item!)
  }

  function deleteTag(name: string) {
    const i = tags.indexOf(name)
    if (i < 0) return
    tags.splice(i, 1)
    selectedTags.delete(name)
    if (tagAnchor.value === name) tagAnchor.value = null
    assets.forEach((a) => {
      if (a.tags.includes(name)) a.tags = a.tags.filter((x) => x !== name)
    })
  }

  const sortOrder = ref<SortOrder>('newest')
  const viewOptions = ref<ViewOptions>({
    groupByJob: false,
    showPreviews: false,
    showName: true,
    showDetails: true,
    showLabels: true,
  })
  /**
   * Top-level experience mode (replaces the old grid/masonry toggle):
   *   'manage' → uniform square grid with filenames below each card (DAM default)
   *   'browse' → row-first justified masonry, no filenames; info overlays on hover
   * Layout follows from the mode, so there's no separate layout switch.
   */
  const mode = ref<'manage' | 'browse'>('manage')
  function setMode(m: 'manage' | 'browse') {
    mode.value = m
  }
  /** Browse-mode masonry orientation: row-first justified vs column-balanced
   *  (Pinterest). Only meaningful when mode === 'browse'. */
  const masonryAxis = ref<'row' | 'column'>('row')
  function setMasonryAxis(a: 'row' | 'column') {
    masonryAxis.value = a
  }
  const galleryLayout = computed<GalleryLayout>(() =>
    mode.value !== 'browse'
      ? 'grid'
      : masonryAxis.value === 'column'
        ? 'masonry-column'
        : 'masonry-row',
  )

  /** 1..5; maps to a size-breakpoint index (range depends on mode). */
  const sizeStep = ref<number>(DEFAULT_SIZE_STEP)
  // Browse mode uses a higher size range than Manage (bigger gallery thumbnails).
  const sizeBreakpoint = computed(() => {
    const scale = mode.value === 'browse' ? BROWSE_SIZE_BREAKPOINTS : SIZE_BREAKPOINTS
    return scale[sizeStep.value - 1]!
  })

  /* ── Projects (mock) ──────────────────────────────────────────────────────
   * A project scopes the library to a subset of assets. "All projects" is the
   * union (everything); each real project owns a stable slice (see the asset
   * partition below). Selecting one filters the grid. (ALL_PROJECTS is the
   * module-level export above.) */
  const PROJECT_NAMES = [
    'The Matrix',
    'Personal R&D',
    'Marketing 2026',
    'Coca-Cola Ad',
    'Q3 Launch Site',
    'Brand Library',
    'Client X',
    'Indie Short Film',
  ] as const
  // Active works-in-progress → mostly unpublished drafts; the rest (delivered
  // client work, libraries) are mostly published.
  const DRAFT_HEAVY = new Set<string>(['Personal R&D', 'Indie Short Film', 'The Matrix'])

  /** Reactive working copy so the randomizer button can re-roll names. Includes
   *  the temporary preview assets (gated out of the grid unless "Show preview
   *  assets" is on — see filteredAssets). */
  const assets = reactive(
    [...BASE_ASSETS, ...EXTRA_ASSETS, ...MEDIA_JOB_ASSETS, ...PREVIEW_ASSETS].map((a, i) => {
      // Two axes: every asset belongs to a named PROJECT (round-robin by index)
      // AND has a STATUS — published (shared with the project) or draft (private
      // to its author). Draft-heavy projects are ~80% drafts (active WIP); the
      // rest ~20%. Drafts are always the current user's ("My Drafts" = mine +
      // unpublished — others' drafts aren't visible to me).
      // Every 7th asset is "unfiled" — a personal workflow in no project (the
      // "My workflows" bucket). 7 is coprime with the 8 projects so the carve
      // spreads across them instead of emptying one. Unfiled assets are always
      // the current user's private drafts (you "Publish to" a project later).
      const project = i % 7 === 0 ? MY_WORKFLOWS : PROJECT_NAMES[i % PROJECT_NAMES.length]!
      const isDraft =
        project === MY_WORKFLOWS ? true : DRAFT_HEAVY.has(project) ? i % 5 !== 0 : i % 5 === 4
      // Personal R&D narrative: a few old published assets, then a recent burst of
      // draft test-generations. Override createdAt so its drafts get the newest
      // timestamps (sort to the top, newest-first) and its published sink to the
      // bottom. Other projects keep their original timestamps.
      const createdAt = project === 'Personal R&D' ? (isDraft ? 9000 + i : i) : a.createdAt
      return {
        ...a,
        project,
        status: (isDraft ? 'draft' : 'published') as 'draft' | 'published',
        // Mock authorship — drives "Created by" (Me / Others); drafts are always Me.
        createdBy: isDraft || i % 3 === 0 ? 'Me' : 'Others',
        createdAt,
      }
    }),
  )

  /** Currently-scoped project ("All projects" = no scoping). REAL behavior: a
   *  workflow's media panel opens to the project that workflow belongs to (and
   *  "My workflows" when it's unattributed). This prototype has no real
   *  workflow→project link, so 'Personal R&D' is a hardcoded stand-in default. */
  const selectedProject = ref<string>('Personal R&D')
  function selectProject(name: string) {
    if (name === selectedProject.value) return
    selectedProject.value = name
    // Changing project swaps the visible asset pool — drop the now-offscreen
    // selection so stale selections don't carry across projects.
    clearSelection()
  }
  /** Project list for the switcher: "All projects" (total) + each project with
   *  its asset count. Counts exclude previews (the default-hidden pool), so the
   *  real projects always sum to "All projects". */
  const projects = computed(() => {
    const counts: Record<string, number> = {}
    for (const a of assets) {
      if (a.preview) continue
      counts[a.project] = (counts[a.project] ?? 0) + 1
    }
    // "All projects" (the cross-project firehose) is intentionally NOT offered in
    // either selector — neither the tab nor the dock: a user always works within a
    // specific project (or My Workflows). The constant + filteredAssets handling
    // stay as a defensive no-op for the folders-experiment breadcrumb root.
    return [
      { name: MY_WORKFLOWS, count: counts[MY_WORKFLOWS] ?? 0 },
      ...PROJECT_NAMES.map((p) => ({ name: p, count: counts[p] ?? 0 })),
    ]
  })

  /**
   * Asset selection — lives here (not in AssetGrid) so the header's Select-all
   * and the grid share one source of truth, and selection survives tab switches.
   * Starts empty (nothing selected on load).
   */
  const selectedAssets = reactive(new Set<string>())
  function clearSelection() {
    selectedAssets.clear()
  }

  /** Toggle one asset's favorite flag. */
  function toggleFavorite(name: string) {
    const a = assets.find((x) => x.name === name)
    if (a) a.favorite = !a.favorite
  }

  /**
   * Favorite from a card's star. If the card is part of a multi-selection, the
   * action applies to the WHOLE selection: favorite all when any is unfavorited
   * (mixed → favorite-first), unfavorite all only when every one is already
   * favorited. Otherwise it just toggles the single card.
   */
  function favoriteFromCard(name: string) {
    if (selectedAssets.has(name) && selectedAssets.size > 1) {
      const sel = [...selectedAssets]
        .map((n) => assets.find((a) => a.name === n))
        .filter((a): a is (typeof assets)[number] => !!a)
      const target = !sel.every((a) => a.favorite) // favorite unless all already are
      sel.forEach((a) => (a.favorite = target))
    } else {
      toggleFavorite(name)
    }
  }

  /** Favorite all currently-selected assets. */
  function favoriteSelected() {
    for (const name of selectedAssets) {
      const a = assets.find((x) => x.name === name)
      if (a) a.favorite = true
    }
  }

  /** Publish the selection — flip every selected DRAFT asset to published
   *  (already-published ones are untouched). Right-click → Publish / Publish all.
   *  `toProject` (from "Publish to ›") also FILES unfiled "My workflows" assets
   *  into that project as it publishes them. */
  function publishSelected(toProject?: string) {
    for (const name of selectedAssets) {
      const a = assets.find((x) => x.name === name)
      if (a && a.status === 'draft') {
        a.status = 'published'
        if (toProject && a.project === MY_WORKFLOWS) a.project = toProject
      }
    }
  }
  /** Whether any selected asset is unfiled (in My workflows) → publishing it needs
   *  a destination project ("Publish to ›" instead of a plain "Publish"). */
  const selectionHasUnfiled = computed(() =>
    [...selectedAssets].some((n) => assets.find((a) => a.name === n)?.project === MY_WORKFLOWS),
  )
  /** How many selected assets are still drafts (drives the confirm-dialog count). */
  const selectedDraftCount = computed(
    () =>
      [...selectedAssets].filter((n) => assets.find((a) => a.name === n)?.status === 'draft').length,
  )

  /** True when every selected asset is already favorited (drives the star state). */
  const allSelectedFavorited = computed(
    () =>
      selectedAssets.size > 0 &&
      [...selectedAssets].every((n) => assets.find((a) => a.name === n)?.favorite),
  )

  /** Toggle favorite across the selection: favorite all unless every one is
      already favorited (then unfavorite all) — matches the card-star behavior. */
  function toggleFavoriteSelected() {
    const sel = [...selectedAssets]
      .map((n) => assets.find((a) => a.name === n))
      .filter((a): a is (typeof assets)[number] => !!a)
    if (!sel.length) return
    const target = !sel.every((a) => a.favorite)
    sel.forEach((a) => (a.favorite = target))
  }

  /** Remove all selected assets from the library (toolbar trash), then clear. */
  function deleteSelected() {
    for (const name of [...selectedAssets]) {
      const i = assets.findIndex((a) => a.name === name)
      if (i >= 0) assets.splice(i, 1)
    }
    selectedAssets.clear()
  }

  /* ── Asset details panel ──────────────────────────────────────────────────
   * Opened from the context menu's "Show details". Reflects the live selection:
   * 1 selected → full single-asset view; 2+ → multi view (shared tags only).
   */
  const detailsOpen = ref(false)
  function openDetails() {
    if (selectedAssets.size > 0) detailsOpen.value = true
  }
  function closeDetails() {
    detailsOpen.value = false
  }
  function toggleDetails() {
    if (detailsOpen.value) closeDetails()
    else openDetails()
  }
  // Close automatically when the selection empties out.
  watch(
    () => selectedAssets.size,
    (n) => {
      if (n === 0) detailsOpen.value = false
    },
  )

  type AssetRow = (typeof assets)[number]
  /** The single asset shown when exactly one is selected (else null). */
  const detailAsset = computed<AssetRow | null>(() =>
    selectedAssets.size === 1 ? assets.find((a) => selectedAssets.has(a.name)) ?? null : null,
  )
  /** All assets in the current detail selection. */
  const detailSelectionAssets = computed<AssetRow[]>(() =>
    assets.filter((a) => selectedAssets.has(a.name)),
  )
  /** Tags shared by ALL selected assets (intersection) — the chips for multi. */
  const sharedSelectionTags = computed(() => {
    const sel = detailSelectionAssets.value
    if (sel.length === 0) return []
    return tags.filter((t) => sel.every((a) => a.tags.includes(t)))
  })
  /** Tri-state of a tag across the current selection: all / some / none have it. */
  function tagSelectionState(tag: string): 'all' | 'some' | 'none' {
    const sel = detailSelectionAssets.value
    if (sel.length === 0) return 'none'
    const n = sel.filter((a) => a.tags.includes(tag)).length
    return n === 0 ? 'none' : n === sel.length ? 'all' : 'some'
  }

  /* ── Color labels (a second classification axis, on top of tags) ───────────
   * Single color per asset. Mock state keyed by asset name; mirrors the
   * selection-based tag helpers so the context menu reads/writes it the same way. */
  const assetColors = reactive<Record<string, string>>({})
  /** Tri-state of a color across the selection (id = null → "No label"). */
  function colorSelectionState(id: string | null): 'all' | 'some' | 'none' {
    const sel = detailSelectionAssets.value
    if (sel.length === 0) return 'none'
    const has = (a: AssetRow) => (id === null ? !assetColors[a.name] : assetColors[a.name] === id)
    const n = sel.filter(has).length
    return n === 0 ? 'none' : n === sel.length ? 'all' : 'some'
  }
  /** Set (or clear with id = null) the color label on every selected asset. */
  function setColorForSelection(id: string | null) {
    for (const a of detailSelectionAssets.value) {
      if (id === null) delete assetColors[a.name]
      else assetColors[a.name] = id
    }
  }
  /** Keyboard shortcut: 1..N → toggle the Nth palette color on the selection.
   *  Pressing the same digit again (when the whole selection already has it)
   *  clears it → "No label". Mirrors the context-menu Label submenu order. */
  function toggleLabelDigit(n: number) {
    // Match the sidebar/menu order so the digit lines up with the Nth label shown.
    const label = displayedLabels.value[n - 1]
    if (!label || selectedAssets.size === 0) return
    setColorForSelection(colorSelectionState(label.id) === 'all' ? null : label.id)
  }

  function addTagToAsset(a: AssetRow, tag: string) {
    if (a.tags.includes(tag)) return
    a.tags = [...a.tags, tag] // tagCounts re-derives from asset.tags
  }
  function removeTagFromAsset(a: AssetRow, tag: string) {
    if (!a.tags.includes(tag)) return
    a.tags = a.tags.filter((x) => x !== tag)
  }
  /** Dropdown row toggle: if every selected asset has the tag → remove from all,
      otherwise add it to all (so 'some' → 'all'). */
  function toggleTagForSelection(tag: string) {
    const sel = detailSelectionAssets.value
    if (sel.length === 0) return
    if (sel.every((a) => a.tags.includes(tag))) sel.forEach((a) => removeTagFromAsset(a, tag))
    else sel.forEach((a) => addTagToAsset(a, tag))
  }
  /** Remove a shared-tag chip from every selected asset. */
  function removeTagFromSelection(tag: string) {
    detailSelectionAssets.value.forEach((a) => removeTagFromAsset(a, tag))
  }
  /** Create a brand-new tag (registers it globally) and add it to all selected. */
  function createTagForSelection(name: string) {
    const t = name.trim()
    if (!t) return
    if (!tags.includes(t)) addTag(t)
    detailSelectionAssets.value.forEach((a) => addTagToAsset(a, t))
  }
  /** Inline rename of the single detail asset (keeps the selection in sync). */
  function renameAsset(oldName: string, newName: string) {
    const t = newName.trim()
    if (!t || t === oldName || assets.some((a) => a.name === t)) return
    const a = assets.find((x) => x.name === oldName)
    if (!a) return
    a.name = t
    if (selectedAssets.has(oldName)) {
      selectedAssets.delete(oldName)
      selectedAssets.add(t)
    }
  }

  /* ── Inspect lightbox ─────────────────────────────────────────────────────
   * Full-screen viewer. The inspected asset is mirrored into `selectedAssets`
   * (single) so the reused details panel + tag ops target it. Browsing the
   * carousel / prev-next walks the current filtered view.
   */
  const inspectOpen = ref(false)
  const inspectName = ref<string | null>(null)
  const inspectAsset = computed(() => assets.find((a) => a.name === inspectName.value) ?? null)
  function inspectSelect(name: string) {
    inspectName.value = name
    selectedAssets.clear()
    selectedAssets.add(name)
  }
  function openInspect(name?: string) {
    const n = name ?? [...selectedAssets][0]
    if (!n) return
    inspectSelect(n)
    inspectOpen.value = true
  }
  function closeInspect() {
    inspectOpen.value = false
  }
  /** Step to the prev/next asset in the current filtered view (wraps). */
  function inspectStep(delta: number) {
    const list = filteredAssets.value
    const i = list.findIndex((a) => a.name === inspectName.value)
    if (i < 0 || !list.length) return
    inspectSelect(list[(i + delta + list.length) % list.length]!.name)
  }

  /* ── Quick Look (Space) — macOS-style mini preview ────────────────────────
   * A lighter peek than the full lightbox: Space opens it for the selected
   * asset, ←/→ steps the current view (without disturbing the grid selection),
   * Enter / the Open button escalates to the lightbox, Esc/Space closes.
   */
  const quickLookOpen = ref(false)
  // Like the details popover, Quick Look REFLECTS the selection (first selected),
  // so clicking another card — OR arrow-key navigation (handled by the grid's own
  // keydown: ←/→ = ±1, ↑/↓ = ±a row) — live-updates the preview.
  const quickLookAsset = computed<AssetRow | null>(
    () => assets.find((a) => a.name === [...selectedAssets][0]) ?? null,
  )
  function openQuickLook() {
    if (selectedAssets.size > 0) quickLookOpen.value = true
  }
  function closeQuickLook() {
    quickLookOpen.value = false
  }
  // Persistent (X-only / Esc) but auto-closes when the selection empties out.
  watch(
    () => selectedAssets.size,
    (n) => {
      if (n === 0) quickLookOpen.value = false
    },
  )

  /** Re-roll every asset name + aspect ratio, then prune now-orphaned selections. */
  function randomizeNames() {
    const names = generateNames(assets.length)
    assets.forEach((a, i) => {
      a.name = names[i]!
      // Only images get a re-rolled shape — video stays 16:9, audio stays a
      // square waveform tile with no pixel dimensions.
      if ((a.mediaType ?? 'image') === 'image') {
        const ratio = randomAspect()
        a.aspectRatio = ratio
        a.dimensions = dimsForAspect(ratio)
      }
    })
    for (const n of [...selectedAssets]) {
      if (!assets.some((a) => a.name === n)) selectedAssets.delete(n)
    }
  }

  // Empty the label filter. Per-value delete (NOT .clear()): clearing the set to
  // empty didn't reliably re-trigger the chip-bar computed (it tracks iteration),
  // leaving a stale label chip behind.
  function clearLabelFilter() {
    const set = appliedFilters['label']
    if (set) for (const v of [...set]) set.delete(v)
    labelAnchor.value = null
  }
  function selectCategory(cat: Category) {
    activeCategory.value = cat
    selectedTags.clear()
    tagAnchor.value = null
    // Labels are a sidebar facet too — picking a category clears them as well, so
    // "All" (and the others) fully reset the sidebar selection.
    clearLabelFilter()
    bumpFilters()
    drilledJobId.value = null // navigating the rail exits any per-job drill-in
  }

  // Sidebar tag click — always single-select (Finder-style replace). Multi-select
  // (Shift range / Cmd toggle) was removed: a tag is a single filter, and applying
  // several at once is now an advanced/experimental flow via the filter palette +
  // the "tag matching" experiment.
  function selectTag(tag: string, _event?: MouseEvent) {
    const idx = tags.indexOf(tag)
    if (idx < 0) return
    selectedTags.clear()
    selectedTags.add(tag)
    tagAnchor.value = tag
    // Sidebar tag + label are ONE single-select facet: picking a tag drops any
    // active label (and vice versa). Header flips Tagged ⇄ Labeled accordingly.
    clearLabelFilter()
    bumpFilters()
  }

  function removeTag(tag: string) {
    selectedTags.delete(tag)
    if (tagAnchor.value === tag) tagAnchor.value = null
  }

  /** Additive toggle of a tag's membership (used by the search bar's Tag filter,
      which shares this same selectedTags state with the sidebar). */
  function toggleTag(tag: string) {
    if (selectedTags.has(tag)) selectedTags.delete(tag)
    else selectedTags.add(tag)
    tagAnchor.value = tag
  }

  function clearTags() {
    selectedTags.clear()
    tagAnchor.value = null
  }

  /**
   * Applied filter values from the search palette (mock — these don't filter the
   * asset list, they just surface as chips). One Set per filter type; values are
   * additive (you can apply several Model types, etc.), matching the Figma chip
   * bar. Tag is NOT here — it's shared with the sidebar via `selectedTags`.
   */
  const appliedFilters = reactive<Record<string, Set<string>>>({
    date: new Set(),
    media: new Set(),
    author: new Set(),
    visibility: new Set(),
    label: new Set(),
    model: new Set(),
    lora: new Set(),
    workflow: new Set(),
  })
  // Version tick bumped on every appliedFilters mutation. The chip bar + filter-
  // applied flags read it so they reliably re-run: Vue's tracking of a nested
  // reactive Set (appliedFilters[k]) inside a computed misses a programmatic
  // empty-out (e.g. clearing labels from "All"), so we trigger explicitly.
  const filterTick = ref(0)
  function bumpFilters() {
    filterTick.value++
  }

  /* ── Color labels as a sidebar facet ─────────────────────────────────────────
   * The fixed palette doubles as a Tags-like list in the sidebar: clicking a
   * label filters by it (via the shared appliedFilters['label'] set, whose values
   * are label NAMES). Single-select by default; Shift = range, Cmd/Ctrl = additive
   * — mirroring the tag list. The palette can't be added to or deleted, but each
   * label can be RENAMED (the definable legend); the live name flows everywhere. */
  const labelNames = computed(() => COLOR_LABELS.map((c) => c.name))
  // Option list for the filter menus (reactive, so renames show through there too).
  const labelFilterOptions = computed(() => [LABEL_NONE, ...labelNames.value])
  // The applied-label set IS the sidebar's selection state (stable reference).
  const selectedLabels = appliedFilters['label']!
  // How many assets carry each label (by current name).
  const labelCounts = computed(() => {
    const out: Record<string, number> = {}
    for (const c of COLOR_LABELS) out[c.name] = 0
    for (const a of assets) {
      const c = colorLabelById(assetColors[a.name])
      if (c) out[c.name] = (out[c.name] ?? 0) + 1
    }
    return out
  })
  // Sidebar label order: 'custom' (manual drag order) · 'alpha' (A→Z) · 'color'
  // (grouped by the palette order, then A→Z within a color). Non-destructive, like
  // tag sort — only 'custom' reflects/persists the dragged order.
  const labelSort = ref<'custom' | 'alpha' | 'color'>('custom')
  function setLabelSort(mode: 'custom' | 'alpha' | 'color') {
    labelSort.value = mode
  }
  const displayedLabels = computed(() => {
    if (labelSort.value === 'alpha')
      return [...COLOR_LABELS].sort((a, b) => a.name.localeCompare(b.name))
    if (labelSort.value === 'color')
      return [...COLOR_LABELS].sort(
        (a, b) =>
          LABEL_SWATCHES.indexOf(a.dot) - LABEL_SWATCHES.indexOf(b.dot) ||
          a.name.localeCompare(b.name),
      )
    return COLOR_LABELS
  })

  const labelAnchor = ref<string | null>(null)
  // Sidebar label click — single-select (Finder-style replace), exactly like the
  // sidebar tag click, and the same ONE facet: selecting a label drops any active
  // tag. Header flips to `Labeled as "name"`. (Multi-label is still possible via
  // the filter palette's Label facet — this is just the sidebar shortcut.)
  function selectLabel(name: string, _event?: MouseEvent) {
    const order = labelNames.value
    if (order.indexOf(name) < 0) return
    selectedTags.clear()
    tagAnchor.value = null
    const set = appliedFilters['label']!
    set.clear()
    set.add(name)
    labelAnchor.value = name
    bumpFilters()
  }
  /** Rename a label (definable legend). Fixed id/dot; only the name changes, and
   *  any active filter / anchor on the old name follows it. No add / no delete. */
  function renameLabel(id: string, newName: string) {
    const c = COLOR_LABELS.find((x) => x.id === id)
    if (!c) return
    const to = newName.trim()
    // Reject empties and collisions (names are the filter key + must stay unique).
    if (!to || to === c.name) return
    if (COLOR_LABELS.some((x) => x.id !== id && x.name === to)) return
    const from = c.name
    c.name = to
    const set = appliedFilters['label']!
    if (set.has(from)) {
      set.delete(from)
      set.add(to)
      bumpFilters()
    }
    if (labelAnchor.value === from) labelAnchor.value = to
  }
  /** Add a label with a chosen color (swatch). Names stay unique (filter key). */
  function addLabel(name: string, dot: string) {
    const t = name.trim()
    if (!t || COLOR_LABELS.some((c) => c.name === t)) return
    // New label appears at the top, right under the add row (mirrors tag add).
    COLOR_LABELS.unshift({ id: newLabelId(), name: t, dot })
  }
  /** Recolor a label (swatch picker). id/name unchanged. */
  function recolorLabel(id: string, dot: string) {
    const c = COLOR_LABELS.find((x) => x.id === id)
    if (c) c.dot = dot
  }
  /** Context-menu "Add '…' as a label" flow: create a new label with a chosen
   *  color (or reuse one that already has the name) AND apply it to the
   *  selection. Mirrors createTagForSelection. Names stay globally unique. */
  function createLabelForSelection(name: string, dot: string) {
    const t = name.trim()
    if (!t) return
    let label = COLOR_LABELS.find((c) => c.name === t)
    if (!label) {
      label = { id: newLabelId(), name: t, dot }
      COLOR_LABELS.unshift(label)
    }
    setColorForSelection(label.id)
  }
  /** Delete a label: drop it from the palette, clear it off every asset, and
   *  remove it from any active filter. */
  function deleteLabel(id: string) {
    const i = COLOR_LABELS.findIndex((c) => c.id === id)
    if (i < 0) return
    const removed = COLOR_LABELS[i]!
    for (const a of assets) if (assetColors[a.name] === id) delete assetColors[a.name]
    const set = appliedFilters['label']!
    if (set.has(removed.name)) {
      set.delete(removed.name)
      bumpFilters()
    }
    if (labelAnchor.value === removed.name) labelAnchor.value = null
    COLOR_LABELS.splice(i, 1)
  }
  /** Drag-to-reorder a label: move the item at `from` to land at index `to`. */
  function moveLabel(from: number, to: number) {
    if (from === to || from < 0 || to < 0 || from >= COLOR_LABELS.length || to >= COLOR_LABELS.length)
      return
    const [item] = COLOR_LABELS.splice(from, 1)
    COLOR_LABELS.splice(to, 0, item!)
  }

  /** Favorited is a single toggle, not a value list. */
  const favorited = ref(false)
  /** Previews is a single toggle (like Favorited) — filters to just the temporary
   *  preview assets. Only surfaced in the filter menus when "Show preview assets"
   *  is on; auto-resets when that view option is turned off (below). */
  const previews = ref(false)
  /** Committed free-text search (filters the grid by asset name); shown as a
   *  removable chip in the gallery tab. (The dock has its own local search.) */
  const searchQuery = ref('')

  /** Menu click: toggle a value in/out of its filter type (no checkmark UI — the
      chip bar is the source of truth, so re-selecting an applied value removes it). */
  function toggleFilter(key: string, value: string) {
    const s = appliedFilters[key]
    if (!s) return
    s.has(value) ? s.delete(value) : s.add(value)
    bumpFilters()
  }
  /** Single-select facet (Created by, Visibility): replace the set with exactly
      `value`, or clear it when `value` is '' (the "all"/"everyone" option). */
  function setSingleFilter(key: string, value: string) {
    const s = appliedFilters[key]
    if (!s) return
    s.clear()
    if (value) s.add(value)
    bumpFilters()
  }
  /** Chip × — always removes. */
  function removeFilter(key: string, value: string) {
    appliedFilters[key]?.delete(value)
    bumpFilters()
  }
  function toggleFavorited() {
    favorited.value = !favorited.value
  }
  function togglePreviews() {
    previews.value = !previews.value
  }
  // Turning OFF "Show preview assets" hides every preview, so a lingering Previews
  // filter would empty the grid — reset it (and it's no longer shown in the menus).
  watch(
    () => viewOptions.value.showPreviews,
    (on) => {
      if (!on) previews.value = false
    },
  )
  // Favoriting is an experiment (off by default). Turning it OFF clears any active
  // favorite filter / Favorites category so no hidden state lingers.
  watch(
    () => experiments.favorites,
    (on) => {
      if (!on) {
        favorited.value = false
        if (activeCategory.value === 'favorites') activeCategory.value = 'all'
      }
    },
  )
  function filterTypeCount(key: string) {
    return appliedFilters[key]?.size ?? 0
  }
  /** A single-select option that contradicts the OTHER facet's current value →
   *  returns the reason to disable it (shown as a tooltip), else null. The only
   *  impossible pair is "Created by: Others" × "Visibility: Private": others'
   *  private (unpublished) assets are never visible to you, so the intersection is
   *  always empty. (Everyone + Private is fine — that's just your own private
   *  items.) Symmetric, so the dead-end is unreachable from either facet. */
  function filterValueConflict(key: string, value: string): string | null {
    void filterTick.value // re-evaluate when the other facet's single value changes
    if (key === 'author' && value === 'Others' && appliedFilters['visibility']?.has('Private'))
      return 'Private assets are always your own'
    if (key === 'visibility' && value === 'Private' && appliedFilters['author']?.has('Others'))
      return "You can't see others' private assets"
    return null
  }

  const anyFilterApplied = computed(
    () =>
      (void filterTick.value, false) ||
      favorited.value ||
      previews.value ||
      searchQuery.value.trim().length > 0 ||
      selectedTags.size > 0 ||
      MOCK_FILTER_KEYS.some((k) => appliedFilters[k]!.size > 0),
  )

  function clearAllFilters() {
    favorited.value = false
    previews.value = false
    searchQuery.value = ''
    selectedTags.clear()
    tagAnchor.value = null
    MOCK_FILTER_KEYS.forEach((k) => appliedFilters[k]!.clear())
    bumpFilters()
  }

  /** Flat list for the under-header chip bar: tags + mock filter values + favorited.
   *  (The free-text search is NOT a chip — it stays in the search bar itself, with
   *  its own clear ✕; it still counts toward anyFilterApplied + clearAllFilters.) */
  const appliedFilterChips = computed(() => {
    // Force a dependency on filterTick + every set's .size so this recomputes even
    // when a nested reactive Set is emptied (Vue misses iteration deps on a
    // programmatic empty-out — see the appliedFilters note). `dep` is USED in the
    // guard below so these tracking reads can't be optimized away (a bare
    // `void set.size` statement didn't reliably establish the dependency).
    const dep =
      filterTick.value +
      selectedTags.size +
      MOCK_FILTER_KEYS.reduce((n, k) => n + appliedFilters[k]!.size, 0)
    const out: { key: string; value: string; label: string }[] = []
    if (dep >= 0) {
      for (const t of selectedTags) out.push({ key: 'tag', value: t, label: t })
      for (const k of MOCK_FILTER_KEYS)
        for (const v of appliedFilters[k]!) out.push({ key: k, value: v, label: v })
      if (favorited.value) out.push({ key: 'favorited', value: '', label: 'Favorited' })
      if (previews.value) out.push({ key: 'previews', value: '', label: 'Previews' })
    }
    return out
  })

  function removeChip(chip: { key: string; value: string }) {
    if (chip.key === 'search') searchQuery.value = ''
    else if (chip.key === 'tag') removeTag(chip.value)
    else if (chip.key === 'favorited') favorited.value = false
    else if (chip.key === 'previews') previews.value = false
    else removeFilter(chip.key, chip.value)
  }

  /** Sort a list by the active sort order. Shared by the main pipeline and the
   *  per-job drill-in (so a drilled job honours the user's chosen order too). */
  function sortByActiveOrder<T extends { createdAt: number; name: string }>(list: T[]): T[] {
    const sorted = [...list]
    switch (sortOrder.value) {
      case 'newest':
        sorted.sort((a, b) => b.createdAt - a.createdAt)
        break
      case 'oldest':
        sorted.sort((a, b) => a.createdAt - b.createdAt)
        break
      case 'az':
        sorted.sort((a, b) => a.name.localeCompare(b.name))
        break
      case 'za':
        sorted.sort((a, b) => b.name.localeCompare(a.name))
        break
    }
    return sorted
  }

  /** Filter pipeline: sort → category → tag union. */
  const filteredAssets = computed(() => {
    let result = sortByActiveOrder(assets)
    // Preview assets are temporary (need explicit download) — hidden unless the
    // "Show preview assets" view option is on.
    if (!viewOptions.value.showPreviews) {
      result = result.filter((a) => !a.preview)
    }

    // Project scope: "All projects" = every FILED asset (excludes the unfiled
    // "My workflows" bucket); otherwise just that scope's slice.
    if (selectedProject.value === ALL_PROJECTS) {
      result = result.filter((a) => a.project !== MY_WORKFLOWS)
    } else {
      result = result.filter((a) => a.project === selectedProject.value)
    }

    if (activeCategory.value === 'favorites') {
      result = result.filter((a) => a.favorite)
    } else if (
      activeCategory.value === 'generated' ||
      activeCategory.value === 'imported'
    ) {
      result = result.filter((a) => a.category === activeCategory.value)
    }

    if (selectedTags.size > 0) {
      // match all (default) → intersection (every selected tag · the folder-drill
      // default); match any (experiment) → union (has at least one).
      result = experiments.tagMatchAny
        ? result.filter((a) => a.tags.some((t) => selectedTags.has(t)))
        : result.filter((a) => [...selectedTags].every((t) => a.tags.includes(t)))
    }

    // Media type is REAL (driven by each asset's `mediaType`) — its applied values
    // are the option labels ('Image' / 'Video' / 'Audio' / '3D model'), so map the
    // asset's type to that label and keep it if the label is selected.
    const media = appliedFilters['media']
    if (media && media.size > 0) {
      result = result.filter((a) => media.has(MEDIA_LABELS[a.mediaType ?? 'image']))
    }

    // Created by (REAL): keep assets whose author bucket ("Me" / "Others") is
    // among the selected values.
    const author = appliedFilters['author']
    if (author && author.size > 0) {
      result = result.filter((a) => author.has(a.createdBy))
    }

    // Visibility (REAL): single-select — Private → my drafts, Published → shared.
    const visibility = appliedFilters['visibility']
    if (visibility?.has('Private')) result = result.filter((a) => a.status === 'draft')
    else if (visibility?.has('Published')) result = result.filter((a) => a.status === 'published')

    // Color-label filter (REAL): keep assets whose label NAME (or "No label") is
    // among the selected values.
    const label = appliedFilters['label']
    if (label && label.size > 0) {
      result = result.filter((a) => {
        const c = colorLabelById(assetColors[a.name])
        return label.has(c ? c.name : LABEL_NONE)
      })
    }

    // The Favorited filter is REAL (favoriting is real asset data) — like Media
    // type above, but unlike the mock model/lora/workflow chips (display-only).
    if (favorited.value) {
      result = result.filter((a) => a.favorite)
    }

    // Previews filter — keep only the temporary preview assets. (Only reachable
    // when "Show preview assets" is on, which is also what keeps them in the pool.)
    if (previews.value) {
      result = result.filter((a) => a.preview)
    }

    const q = searchQuery.value.trim().toLowerCase()
    if (q) {
      result = result.filter((a) => a.name.toLowerCase().includes(q))
    }

    return result
  })

  /* ── Group by job ─────────────────────────────────────────────────────────
   * When "Group assets by job" (viewOptions.groupByJob) is on, assets sharing a
   * jobId collapse to ONE cover card (the newest member) carrying a +N badge; the
   * other members are hidden from the grid (reachable via the per-job drill-in —
   * a later pass). Off → the flat filtered list. Tab only for now. */
  const jobMembers = computed(() => {
    const m = new Map<string, AssetRow[]>()
    if (!viewOptions.value.groupByJob) return m
    for (const a of filteredAssets.value) {
      if (!a.jobId) continue
      const arr = m.get(a.jobId)
      if (arr) arr.push(a)
      else m.set(a.jobId, [a])
    }
    return m
  })
  /** jobId → cover (newest member) name, for jobs with 2+ members in this view. */
  const jobCovers = computed(() => {
    const covers = new Map<string, string>()
    for (const [job, members] of jobMembers.value) {
      if (members.length < 2) continue
      const cover = members.reduce((best, a) => (a.createdAt > best.createdAt ? a : best))
      covers.set(job, cover.name)
    }
    return covers
  })
  /* ── Per-job drill-in ──────────────────────────────────────────────────────
   * Clicking a group cover's +N badge enters that job: the grid shows just that
   * job's outputs (all members — ignoring grouping + the category/tag/preview
   * filters, like a folder, but HONOURING the active sort), and the header swaps
   * its title for a breadcrumb (parent category crumb = back, final crumb = the
   * cover/output name). Tab view only. */
  const drilledJobId = ref<string | null>(null)
  function openJob(jobId?: string) {
    if (!jobId) return
    drilledJobId.value = jobId
    selectedAssets.clear()
  }
  function exitJob() {
    drilledJobId.value = null
  }
  /** Members of the drilled job (all of them, unfiltered), sorted by active order. */
  const drilledMembers = computed(() =>
    drilledJobId.value
      ? sortByActiveOrder(assets.filter((a) => a.jobId === drilledJobId.value))
      : [],
  )
  /** Breadcrumb label for the drilled job = its cover (newest member / "final"
   *  output) name. Computed from ALL members so it's stable regardless of filters. */
  const drilledLabel = computed(() => {
    if (!drilledJobId.value) return null
    const members = assets.filter((a) => a.jobId === drilledJobId.value)
    if (!members.length) return null
    return members.reduce((best, a) => (a.createdAt > best.createdAt ? a : best)).name
  })

  /** The list the grid renders: a drilled job's members, else grouped covers. */
  const displayAssets = computed(() => {
    if (drilledJobId.value) return drilledMembers.value
    if (!viewOptions.value.groupByJob) return filteredAssets.value
    const covers = jobCovers.value
    return filteredAssets.value.filter(
      (a) => !a.jobId || !covers.has(a.jobId) || covers.get(a.jobId) === a.name,
    )
  })
  /** cover name → TOTAL outputs the job produced (cover included). Drives the
   *  group badge (⧉N) and the group-aware selection count. */
  const groupCounts = computed(() => {
    const counts: Record<string, number> = {}
    // No nested grouping: inside a drilled job, members never carry a group badge.
    if (drilledJobId.value) return counts
    for (const [job, members] of jobMembers.value) {
      if (members.length < 2) continue
      const coverName = jobCovers.value.get(job)
      if (coverName) counts[coverName] = members.length
    }
    return counts
  })

  /**
   * Count shown in the selection toolbar. When grouping is on, a selected GROUP
   * COVER stands in for the whole job, so it counts as ALL the outputs it groups
   * (its ⧉N badge = total group size) rather than a single card. Off / drilled
   * in → each selected card counts 1.
   */
  const selectionCount = computed(() => {
    if (!viewOptions.value.groupByJob || drilledJobId.value) return selectedAssets.size
    let total = 0
    for (const name of selectedAssets) total += groupCounts.value[name] ?? 1
    return total
  })

  /** True when every currently-visible (displayed) asset is already selected. */
  const allVisibleSelected = computed(
    () =>
      displayAssets.value.length > 0 &&
      displayAssets.value.every((a) => selectedAssets.has(a.name)),
  )

  /** "Select all" — toggles selection of just what's visible (the displayed list). */
  function toggleSelectAll() {
    if (allVisibleSelected.value) clearSelection()
    else displayAssets.value.forEach((a) => selectedAssets.add(a.name))
  }

  /** Header text:
   *  - 0 tags: active category label
   *  - 1 tag : `Tagged with "name"`
   *  - 2+    : mode-aware — `Tagged with all of these` (intersection, default) or
   *            `Tagged with any of these` (union, when the match-any experiment is on),
   *            so the AND/OR logic is explicit (the chips name the actual tags).
   */
  const headerTitle = computed(() => {
    void filterTick.value // react to label-set mutations (nested Set)
    if (selectedTags.size === 1) {
      const [only] = selectedTags
      return `Tagged with "${only}"`
    }
    if (selectedTags.size > 1)
      return experiments.tagMatchAny ? 'Tagged with any of these' : 'Tagged with all of these'
    // Sidebar Labels are the same single-select facet as tags → `Labeled as "Red"`.
    const labels = appliedFilters['label']
    if (labels && labels.size === 1) {
      const [only] = labels
      return only ? `Labeled as "${only}"` : 'Labeled "No label"'
    }
    if (labels && labels.size > 1) return 'Labeled as any of these'
    return CATEGORY_LABELS[activeCategory.value]
  })

  // Drilled into a job → count its members; otherwise the filtered total.
  const headerCount = computed(() =>
    drilledJobId.value ? drilledMembers.value.length : filteredAssets.value.length,
  )

  const selectedTagsArray = computed(() => Array.from(selectedTags))

  return {
    // state
    activeCategory,
    projects,
    /** Named projects only (no "All projects"/"My workflows") — the "Publish to ›"
     *  destinations. */
    projectNames: PROJECT_NAMES,
    selectedProject,
    selectProject,
    selectedTags,
    tags,
    tagCounts,
    projectTagCounts,
    tagSort,
    displayedTags,
    sortOrder,
    viewOptions,
    sizeStep,
    mode,
    setMode,
    masonryAxis,
    setMasonryAxis,
    galleryLayout,
    // actions
    selectCategory,
    selectTag,
    addTag,
    toggleTag,
    renameTag,
    deleteTag,
    deleteSelectedTags,
    moveTag,
    setTagSort,
    removeTag,
    clearTags,
    // applied search-palette filters (mock) + chip bar
    appliedFilters,
    favorited,
    previews,
    searchQuery,
    toggleFilter,
    setSingleFilter,
    removeFilter,
    toggleFavorited,
    togglePreviews,
    filterTypeCount,
    filterValueConflict,
    anyFilterApplied,
    clearAllFilters,
    appliedFilterChips,
    removeChip,
    randomizeNames,
    clearSelection,
    toggleSelectAll,
    toggleFavorite,
    favoriteFromCard,
    favoriteSelected,
    toggleFavoriteSelected,
    allSelectedFavorited,
    publishSelected,
    selectedDraftCount,
    selectionHasUnfiled,
    deleteSelected,
    // asset details panel
    detailsOpen,
    openDetails,
    closeDetails,
    toggleDetails,
    detailAsset,
    detailSelectionAssets,
    sharedSelectionTags,
    tagSelectionState,
    toggleTagForSelection,
    removeTagFromSelection,
    createTagForSelection,
    // color labels
    assetColors,
    colorSelectionState,
    setColorForSelection,
    createLabelForSelection,
    toggleLabelDigit,
    labelFilterOptions,
    colorLabels: COLOR_LABELS,
    displayedLabels,
    labelSort,
    setLabelSort,
    selectedLabels,
    labelCounts,
    selectLabel,
    renameLabel,
    addLabel,
    recolorLabel,
    deleteLabel,
    moveLabel,
    renameAsset,
    // inspect lightbox
    inspectOpen,
    inspectName,
    inspectAsset,
    openInspect,
    closeInspect,
    inspectSelect,
    inspectStep,
    // quick look (space)
    quickLookOpen,
    quickLookAsset,
    openQuickLook,
    closeQuickLook,
    // derived
    filteredAssets,
    displayAssets,
    groupCounts,
    selectionCount,
    drilledJobId,
    drilledLabel,
    openJob,
    exitJob,
    headerTitle,
    headerCount,
    selectedTagsArray,
    sizeBreakpoint,
    // selection
    selectedAssets,
    allVisibleSelected,
  }
}
