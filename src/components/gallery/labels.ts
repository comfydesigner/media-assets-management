/**
 * Color labels — a second, neutral classification axis on top of tags (single
 * color per asset, Finder/Lightroom-style). A user-managed list: rename, recolor,
 * reorder (drag), add, and delete — seeded with 6 defaults. Names are the
 * "meanings" (a definable legend, e.g. "Approved").
 */
import { reactive } from 'vue'

export interface ColorLabel {
  id: string
  name: string
  /** CSS color for the swatch dot. */
  dot: string
}

// Reactive so edits (rename / recolor / reorder / add / delete) propagate
// everywhere the label is shown — card pills, chips, filter menus, sidebar —
// without re-plumbing. Seeded with 6 defaults; the user can change all of it.
export const COLOR_LABELS: ColorLabel[] = reactive([
  { id: 'red', name: 'Red', dot: '#e5484d' },
  { id: 'orange', name: 'Orange', dot: '#f76b15' },
  { id: 'yellow', name: 'Yellow', dot: '#ffb224' },
  { id: 'green', name: 'Green', dot: '#46a758' },
  { id: 'blue', name: 'Blue', dot: '#0b8ce9' },
  { id: 'purple', name: 'Purple', dot: '#8e4ec6' },
])

/** The fixed set of label colors the user can choose from (add / recolor) — the
 *  6 defaults. Many labels may share a color; only NAMES must be unique. */
export const LABEL_SWATCHES = [
  '#e5484d', // red
  '#f76b15', // orange
  '#ffb224', // yellow
  '#46a758', // green
  '#0b8ce9', // blue
  '#8e4ec6', // purple
]

let labelIdSeq = 0
/** Stable-enough unique id for a newly-created label. */
export const newLabelId = () => `label-${Date.now().toString(36)}-${labelIdSeq++}`

export const colorLabelById = (id: string | null | undefined) =>
  id ? COLOR_LABELS.find((c) => c.id === id) : undefined
export const colorLabelByName = (name: string) => COLOR_LABELS.find((c) => c.name === name)

/** Sentinel filter value for unlabeled assets. */
export const LABEL_NONE = 'No label'
/** Filter options (by NAME) for the Label filter — "No label" first, then palette order. */
export const LABEL_FILTER_OPTIONS = [LABEL_NONE, ...COLOR_LABELS.map((c) => c.name)]
