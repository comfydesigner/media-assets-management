# Media Assets — User Flows

A breakdown of the user flows in the Media Assets prototype, as user stories.

## Browsing & navigation

- As a user, I switch between the Media Assets tab and my workflow tabs from the tab bar.
- As a user, I access my assets without leaving my workflow via the Media Assets dock (panel) beside the canvas.
- As a user, I toggle the dock open/closed from its icon in the workflow rail.
- As a user, I resize the dock by dragging its edge.
- As a user, I reopen the Media Assets tab after closing it (the dock's "Open" button brings the single tab back).
- As a user, I expect the dock and the tab to stay in sync — my filters, search, sort, group drill-in, and selection carry over between them.

## Viewing assets

- As a user, I switch layouts: List, Grid (small/large), Masonry (rows/columns), and I scale grid thumbnails with the size slider.
- As a user, I toggle show file name and show file details on/off (locked on in list view).
- As a user, I recognize asset types at a glance — gradient poster for images/video, waveform for audio, a rendered model for 3D, with a duration pill on video/audio.
- As a user, I inspect an asset full-screen (double-click or Enter) with a filmstrip to step through, and Quick Look a fast preview with Space.
- As a user, I mock-play video/audio by clicking the play affordance — it flips to pause and the duration counts up (0:05 / 2:30), resetting when I deselect.
- As a user, I open an asset details view — the full panel in the tab, a compact popover in the dock — showing metadata, generation details, tags, and the color label.

## Previews

- As a user, freshly-generated preview assets (temporary, not yet saved) are hidden by default, so my library shows only saved assets.
- As a user, I turn on "Show preview assets" (in the Views menu) to surface these temporary outputs — each carries a prominent "PREV." badge reminding me to download it to save.
- As a user, once previews are shown I filter to just them with the Previews toggle (it only appears while "Show preview assets" is on, and turning that off clears the filter).

## Selecting

- As a user, I click to select one asset; Cmd/Ctrl-click to add/remove; Shift-click for a range; marquee-drag to rubber-band select.
- As a user, I Select all / Deselect all, or press Cmd/Ctrl+A to select all loaded assets once I've selected at least one (and on the canvas, Cmd+A selects all nodes).
- As a user, I arrow-key navigate the grid, wrapping at row ends.
- As a user, when I select a grouped (job) asset, it counts as all the outputs in that job.

## Tags

- As a user, I see all tags in the side panel and filter by clicking one (single-select by default; Shift/Cmd-click for several).
- As a user, I combine multiple tags and choose Match all (intersection) or Match any (union) — so I can drill to "the subset that has both tags."
- As a user, I add tags to assets (context menu, details panel/popover), create a new tag inline, and bulk-tag a multi-selection.
- As a user, I rename a tag (right-click → Rename, or double-click), delete it, reorder tags by dragging, and sort them (custom / A→Z).

## Color labels

- As a user, I assign a single color label to an asset (No label · Red · Orange · Yellow · Green · Blue) from the context menu, selection toolbar, details panel, or dock popover — all opening the same picker.
- As a user, I bulk-label a selection, and I clear a label with "No label."
- As a user, I filter by color label (including "No label" for unlabeled), with the colors shown as swatches everywhere.

## Favorites

- As a user, I favorite/unfavorite an asset (star) individually or in bulk, and filter to Favorites.

## Search & filtering

- As a user, I free-text search asset names.
- As a user, I open a filter palette (search bar in the tab, filter button in the dock) to filter by Date (range/presets), Tag, Media type, Favorited, Label, Model type, LoRA model, Workflow name.
- As a user, in the dock filter I type a value and pick it directly (flat search) without drilling into its category first.
- As a user, I see my applied filters as removable chips and Clear filters at once.
- As a user, I sort by Newest / Oldest / Alphabetical (A→Z, Z→A).

## Grouping by job

- As a user, I can still group assets by the job that produced them — each job collapses to one cover with a ⧉ N count badge.
- As a user, I can drill into a job to see all its outputs (breadcrumb to get back), and selecting the group acts on the whole job.

## Bulk actions (selection toolbar)

- As a user, with a selection I can Download, Favorite, Label, Tag, or Delete in one go.

## Workflow integration

- As a user, I drag assets from the dock onto the canvas to create Load Image nodes.
- As a user, I Insert into workflow (choosing which open workflow), Open as a workflow in a new tab, or Export workflow from an asset.
- As a user, on a Save Image node I build a filename_prefix by typing % to insert variables (project, dimensions, seed, date, node properties…) and add tags.
- As a user, I run the workflow, select/delete nodes, and manage the graph.
