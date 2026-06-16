/**
 * Color labels — a second, neutral classification axis on top of tags (single
 * color per asset, Finder/Lightroom-style). Starting with 5 colors. The `name`s
 * are placeholder "meanings" the user can redefine later (a definable legend is a
 * follow-up); for now they're just the colors.
 */
import { reactive } from 'vue'

export interface ColorLabel {
  id: string
  name: string
  /** CSS color for the swatch dot. */
  dot: string
}

// Reactive so the sidebar's rename (the definable legend) propagates everywhere
// the name is shown — card pills, chips, filter menus — without re-plumbing. The
// `id`/`dot` are fixed; only `name` is user-editable. The palette is fixed too
// (no add / no delete).
export const COLOR_LABELS: ColorLabel[] = reactive([
  { id: 'red', name: 'Red', dot: '#e5484d' },
  { id: 'orange', name: 'Orange', dot: '#f76b15' },
  { id: 'yellow', name: 'Yellow', dot: '#ffb224' },
  { id: 'green', name: 'Green', dot: '#46a758' },
  { id: 'blue', name: 'Blue', dot: '#0b8ce9' },
  { id: 'purple', name: 'Purple', dot: '#8e4ec6' },
])

export const colorLabelById = (id: string | null | undefined) =>
  id ? COLOR_LABELS.find((c) => c.id === id) : undefined
export const colorLabelByName = (name: string) => COLOR_LABELS.find((c) => c.name === name)

/** Sentinel filter value for unlabeled assets. */
export const LABEL_NONE = 'No label'
/** Filter options (by NAME) for the Label filter — "No label" first, then palette order. */
export const LABEL_FILTER_OPTIONS = [LABEL_NONE, ...COLOR_LABELS.map((c) => c.name)]
