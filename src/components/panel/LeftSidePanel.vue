<script setup lang="ts">
import {
  Blend,
  CircleHelp,
  Folder,
  Star,
  Tag as TagIcon,
  Upload,
  X,
} from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import NavItem from './NavItem.vue'
import LabelSwatchGrid from './LabelSwatchGrid.vue'
import { useExperiments } from '@/composables/useExperiments'
import ImageAiEditIcon from '@/components/icons/ImageAiEditIcon.vue'
import TagContextMenu from './TagContextMenu.vue'
import TagMenu, { type TagSort } from './TagMenu.vue'
import LabelMenu, { type LabelSort } from './LabelMenu.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { MAX_TAG_LENGTH, type Category } from '@/components/gallery/types'
import { LABEL_SWATCHES, type ColorLabel } from '@/components/gallery/labels'

const props = defineProps<{
  activeCategory: Category
  selectedTags: ReadonlySet<string>
  tags: string[]
  tagCounts: Record<string, number>
  sortMode: TagSort
  /** Color-label list (already sorted per labelSort) — renameable, recolorable,
   *  reorderable, add/delete. */
  labels: ColorLabel[]
  labelSort: LabelSort
  /** Applied label filter — the sidebar Labels selection (label NAMES). */
  selectedLabels: ReadonlySet<string>
  labelCounts: Record<string, number>
}>()
const emit = defineEmits<{
  'select-category': [value: Category]
  'select-tag': [tag: string, event: MouseEvent]
  'rename-tag': [oldName: string, newName: string]
  'delete-tag': [name: string]
  'delete-selected-tags': []
  'move-tag': [from: number, to: number]
  'set-sort': [mode: TagSort]
  'select-label': [name: string, event: MouseEvent]
  'rename-label': [id: string, newName: string]
  'add-label': [name: string, dot: string]
  'recolor-label': [id: string, dot: string]
  'delete-label': [id: string]
  'move-label': [from: number, to: number]
  'set-label-sort': [mode: LabelSort]
}>()

const experiments = useExperiments()

// Favorites is gated behind the "Favorites (star)" experiment — dropped from the
// category list when the flag is off.
const topNav = computed<{ label: string; icon: any; key: Category }[]>(() => [
  { label: 'All', icon: Folder, key: 'all' },
  ...(experiments.favorites
    ? [{ label: 'Favorites', icon: Star, key: 'favorites' as Category }]
    : []),
  { label: 'Generated', icon: ImageAiEditIcon, key: 'generated' },
  { label: 'Uploaded', icon: Upload, key: 'imported' },
])

const scrollRef = ref<HTMLElement | null>(null)

/**
 * Whether the tag list overflows. When it does, the scroll container is nudged
 * 6px into the right gutter (-mr-1.5) so the 6px scrollbar sits beside the rows
 * instead of shrinking them — keeping the row right edge aligned in BOTH states.
 * (scrollbar-gutter can't be used: it reserves the UA default width, not 6px.)
 */
const isOverflowing = ref(false)
let ro: ResizeObserver | null = null
function updateOverflow() {
  const el = scrollRef.value
  if (el) isOverflowing.value = el.scrollHeight > el.clientHeight + 1
}
onMounted(() => {
  updateOverflow()
  ro = new ResizeObserver(updateOverflow)
  if (scrollRef.value) ro.observe(scrollRef.value)
})
onBeforeUnmount(() => {
  ro?.disconnect()
  window.removeEventListener('pointerdown', onRenameOutside, true)
  window.removeEventListener('pointerdown', onLabelRenameOutside, true)
  window.removeEventListener('pointerdown', onLabelAddOutside, true)
  window.removeEventListener('pointerdown', onSwatchOutside, true)
})
watch(() => props.tags.length, () => nextTick(updateOverflow))

/* Right-click tag → rename / delete (single) or delete-selected (multi) */
const tagMenu = ref<{ x: number; y: number; tag: string; multiple: boolean } | null>(null)
const renaming = ref<string | null>(null)
const renameValue = ref('')
// Function ref (not a string ref): the input lives inside the tag v-for, where a
// string ref would resolve to an ARRAY — so focus()/select() silently no-op. Only
// one rename input is ever mounted (v-if), so this captures that single element.
const renameInputRef = ref<HTMLInputElement | null>(null)
function setRenameInput(el: unknown) {
  renameInputRef.value = (el as HTMLInputElement) ?? null
}

function onTagContextMenu(tag: string, e: MouseEvent) {
  e.preventDefault()
  // Multi menu when right-clicking within a multi-tag selection.
  const multiple = props.selectedTags.size > 1 && props.selectedTags.has(tag)
  tagMenu.value = { x: e.clientX, y: e.clientY, tag, multiple }
}
// Tag deletion is destructive (removes the tag from EVERY asset) → confirm first.
const tagDelete = ref<{ bulk: boolean; tag?: string; count: number } | null>(null)
function onDeleteSelectedTags() {
  tagMenu.value = null
  tagDelete.value = { bulk: true, count: props.selectedTags.size }
}
function confirmTagDelete() {
  const d = tagDelete.value
  if (!d) return
  if (d.bulk) emit('delete-selected-tags')
  else if (d.tag) emit('delete-tag', d.tag)
  tagDelete.value = null
}
// Enter rename mode for a tag, then focus + select-all so the user can type over
// it immediately. Shared by the context-menu "Rename tag" and double-click.
async function beginRename(tag: string) {
  renaming.value = tag
  renameValue.value = tag
  await nextTick()
  renameInputRef.value?.focus()
  renameInputRef.value?.select()
}
function startRename() {
  const tag = tagMenu.value?.tag
  tagMenu.value = null
  if (tag) beginRename(tag)
}
function commitRename() {
  const from = renaming.value
  const to = renameValue.value.trim()
  if (from && to && to !== from) emit('rename-tag', from, to)
  renaming.value = null
}
function cancelRename() {
  renaming.value = null
}
// Commit the rename when the user interacts ANYWHERE outside the rename field —
// selecting another tag, clicking the grid, etc. (`@blur` alone misses cases and
// can be flaky.) Listener is attached only while renaming, and after the click
// that started it, so it never dismisses itself immediately.
function onRenameOutside(e: PointerEvent) {
  const row = renameInputRef.value?.parentElement
  if (row && !row.contains(e.target as Node)) commitRename()
}
watch(renaming, (val) => {
  if (val) window.addEventListener('pointerdown', onRenameOutside, true)
  else window.removeEventListener('pointerdown', onRenameOutside, true)
})
function onDeleteTag() {
  const tag = tagMenu.value?.tag
  tagMenu.value = null
  if (tag) tagDelete.value = { bulk: false, tag, count: props.tagCounts[tag] ?? 0 }
}

/* Drag-to-reorder tags */
const dragFrom = ref<number | null>(null)
const dragOver = ref<number | null>(null)

function onDragStart(i: number, e: DragEvent) {
  dragFrom.value = i
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
function onDragOver(i: number) {
  if (dragFrom.value !== null) dragOver.value = i
}
function onDrop(i: number) {
  if (dragFrom.value !== null) emit('move-tag', dragFrom.value, i)
  dragFrom.value = null
  dragOver.value = null
}
function onDragEnd() {
  dragFrom.value = null
  dragOver.value = null
}

/* ── Labels (user-managed: rename · recolor · reorder · add · delete) ──────────
 * Mirrors the tag flows but keyed by the label's stable id, plus a color. */
const labelMenu = ref<{ x: number; y: number; id: string } | null>(null)
const renamingLabel = ref<string | null>(null) // label id
const renameLabelValue = ref('')
const renameLabelInputRef = ref<HTMLInputElement | null>(null)
function setRenameLabelInput(el: unknown) {
  renameLabelInputRef.value = (el as HTMLInputElement) ?? null
}
function onLabelContextMenu(label: ColorLabel, e: MouseEvent) {
  e.preventDefault()
  labelMenu.value = { x: e.clientX, y: e.clientY, id: label.id }
}
async function beginRenameLabel(label: ColorLabel) {
  renamingLabel.value = label.id
  renameLabelValue.value = label.name
  await nextTick()
  renameLabelInputRef.value?.focus()
  renameLabelInputRef.value?.select()
}
function startRenameLabel() {
  const id = labelMenu.value?.id
  labelMenu.value = null
  const label = props.labels.find((l) => l.id === id)
  if (label) beginRenameLabel(label)
}
function commitRenameLabel() {
  const id = renamingLabel.value
  const to = renameLabelValue.value.trim()
  if (id && to) emit('rename-label', id, to)
  renamingLabel.value = null
}
function cancelRenameLabel() {
  renamingLabel.value = null
}
function onLabelRenameOutside(e: PointerEvent) {
  const row = renameLabelInputRef.value?.parentElement
  if (row && !row.contains(e.target as Node)) commitRenameLabel()
}
watch(renamingLabel, (val) => {
  if (val) window.addEventListener('pointerdown', onLabelRenameOutside, true)
  else window.removeEventListener('pointerdown', onLabelRenameOutside, true)
})

/* Add label — inline row with a color (swatch) + name. */
const addingLabel = ref(false)
const newLabelName = ref('')
const newLabelDot = ref(LABEL_SWATCHES[0]!)
const labelAddRowRef = ref<HTMLElement | null>(null)
const newLabelInputRef = ref<HTMLInputElement | null>(null)
// Default the new color to the first swatch not already used (cycles back if all used).
function firstUnusedSwatch() {
  const used = new Set(props.labels.map((l) => l.dot))
  return LABEL_SWATCHES.find((s) => !used.has(s)) ?? LABEL_SWATCHES[0]!
}
async function startAddingLabel() {
  addingLabel.value = true
  newLabelName.value = ''
  newLabelDot.value = firstUnusedSwatch()
  await nextTick()
  newLabelInputRef.value?.focus()
}
function commitAddLabel() {
  const name = newLabelName.value.trim()
  if (name && name.length <= MAX_TAG_LENGTH) {
    emit('add-label', name, newLabelDot.value)
    newLabelName.value = '' // keep open to add several; advance the default color
    newLabelDot.value = firstUnusedSwatch()
    newLabelInputRef.value?.focus()
  }
}
function cancelAddLabel() {
  addingLabel.value = false
  newLabelName.value = ''
}
function onLabelAddOutside(e: PointerEvent) {
  const inSwatch = swatchPicker.value && (e.target as HTMLElement).closest('[data-swatch-popover]')
  if (labelAddRowRef.value && !labelAddRowRef.value.contains(e.target as Node) && !inSwatch)
    cancelAddLabel()
}
watch(addingLabel, (open) => {
  if (open) window.addEventListener('pointerdown', onLabelAddOutside, true)
  else window.removeEventListener('pointerdown', onLabelAddOutside, true)
})

/* Swatch picker popover — shared by the add row's color button and "Change color". */
const swatchPicker = ref<{ x: number; y: number; target: 'new' | string; current: string } | null>(
  null,
)
function openSwatchForNew(e: MouseEvent) {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  swatchPicker.value = { x: r.left, y: r.bottom + 4, target: 'new', current: newLabelDot.value }
}
function startRecolorLabel() {
  const m = labelMenu.value
  labelMenu.value = null
  if (!m) return
  const label = props.labels.find((l) => l.id === m.id)
  swatchPicker.value = { x: m.x, y: m.y, target: m.id, current: label?.dot ?? '' }
}
function pickSwatch(dot: string) {
  const p = swatchPicker.value
  if (!p) return
  if (p.target === 'new') newLabelDot.value = dot
  else emit('recolor-label', p.target, dot)
  swatchPicker.value = null
}
function onSwatchOutside(e: PointerEvent) {
  const t = e.target as HTMLElement
  if (!t.closest('[data-swatch-popover]') && !t.closest('[data-swatch-trigger]'))
    swatchPicker.value = null
}
watch(swatchPicker, (v) => {
  if (v) window.addEventListener('pointerdown', onSwatchOutside, true)
  else window.removeEventListener('pointerdown', onSwatchOutside, true)
})

/* Delete label (destructive: clears the label off its assets) → confirm. */
const labelDelete = ref<{ id: string; name: string; count: number } | null>(null)
function onDeleteLabel() {
  const id = labelMenu.value?.id
  labelMenu.value = null
  const label = props.labels.find((l) => l.id === id)
  if (label) labelDelete.value = { id: label.id, name: label.name, count: props.labelCounts[label.name] ?? 0 }
}
function confirmLabelDelete() {
  const d = labelDelete.value
  if (!d) return
  emit('delete-label', d.id)
  labelDelete.value = null
}

/* Drag-to-reorder labels (same pattern as tags). */
const labelDragFrom = ref<number | null>(null)
const labelDragOver = ref<number | null>(null)
function onLabelDragStart(i: number, e: DragEvent) {
  labelDragFrom.value = i
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
function onLabelDragOver(i: number) {
  if (labelDragFrom.value !== null) labelDragOver.value = i
}
function onLabelDrop(i: number) {
  if (labelDragFrom.value !== null) emit('move-label', labelDragFrom.value, i)
  labelDragFrom.value = null
  labelDragOver.value = null
}
function onLabelDragEnd() {
  labelDragFrom.value = null
  labelDragOver.value = null
}
</script>

<template>
  <aside
    class="flex h-full w-56 flex-col border-r border-border-default bg-base-background px-4 pb-4 pt-3"
  >
    <!-- Header -->
    <div class="flex h-12 items-center px-4">
      <h1 class="text-base font-bold leading-tight text-base-foreground">
        Media Assets
      </h1>
    </div>

    <!-- Nav Options -->
    <div class="flex min-h-0 flex-1 flex-col gap-6 pt-3">
      <!-- Top categories -->
      <div class="flex flex-col">
        <NavItem
          v-for="item in topNav"
          :key="item.key"
          :label="item.label"
          :icon="item.icon"
          :selected="activeCategory === item.key && selectedTags.size === 0 && selectedLabels.size === 0"
          @click="emit('select-category', item.key)"
        />
      </div>

      <!-- Tags collapsible (no overflow-hidden so the scrollbar can sit in the gutter) -->
      <div class="flex min-h-0 flex-1 flex-col">
        <!-- Category header (non-interactive label + combined tag options menu) -->
        <div class="flex items-center">
          <div class="flex h-10 flex-1 items-center gap-2 px-4">
            <TagIcon class="size-4 shrink-0" :stroke-width="1.5" />
            <span class="text-sm leading-normal text-base-foreground">Tags</span>
          </div>
          <TagMenu :mode="sortMode" @select="emit('set-sort', $event)" />
        </div>

        <!--
          Real scroll container. overflow-y-auto = the thin scrollbar only
          shows when the list overflows. `-mr-1.5` + `scrollbar-gutter: stable`
          park the 6px scrollbar in the panel's right padding gutter, so the row
          content's right edge stays aligned with the + button (rows = 16..208,
          scrollbar = 208..214) in both scrolling and non-scrolling states.
        -->
        <div
          ref="scrollRef"
          class="flex min-h-0 flex-1 flex-col overflow-y-auto"
          :class="isOverflowing ? '-mr-1.5' : ''"
        >
          <div
            v-for="(tag, i) in tags"
            :key="tag"
            :draggable="sortMode === 'custom' && renaming !== tag"
            class="shrink-0 rounded-lg border-t-2 transition-colors"
            :class="[
              dragOver === i && dragFrom !== null && dragFrom !== i
                ? 'border-azure-600'
                : 'border-transparent',
              dragFrom === i && 'opacity-50',
            ]"
            @dragstart="onDragStart(i, $event)"
            @dragover.prevent="onDragOver(i)"
            @drop="onDrop(i)"
            @dragend="onDragEnd"
          >
            <!-- Inline rename input — an azure ring (+ the pre-selected text) makes
                 it read clearly as an ACTIVE editable field, not just a selected tag. -->
            <div
              v-if="renaming === tag"
              class="flex h-10 min-h-10 shrink-0 items-center gap-2 rounded-lg bg-tertiary-background pl-10 pr-4 ring-1 ring-inset ring-azure-600"
            >
              <input
                :ref="setRenameInput"
                v-model="renameValue"
                type="text"
                class="min-w-0 flex-1 bg-transparent text-sm leading-normal text-base-foreground focus:outline-none"
                @keydown.stop
                @keydown.enter="commitRename"
                @keydown.esc="cancelRename"
                @blur="commitRename"
              />
            </div>
            <NavItem
              v-else
              :label="tag"
              :count="tagCounts[tag]"
              :selected="selectedTags.size === 1 && selectedTags.has(tag)"
              :indent="true"
              @click="emit('select-tag', tag, $event)"
              @dblclick="beginRename(tag)"
              @contextmenu="onTagContextMenu(tag, $event)"
            />
          </div>
        </div>
      </div>

      <!-- Labels — a user-managed color palette that doubles as a filter facet
           (like Tags): add, rename, recolor, reorder (drag), delete. Shares the
           remaining height equally with Tags (both flex-1). -->
      <div class="flex min-h-0 flex-1 flex-col">
        <div class="flex items-center">
          <div class="flex h-10 flex-1 items-center gap-2 px-4">
            <Blend class="size-4 shrink-0" :stroke-width="1.5" />
            <span class="text-sm leading-normal text-base-foreground">Labels</span>
          </div>
          <LabelMenu
            :mode="labelSort"
            @add="startAddingLabel"
            @select="emit('set-label-sort', $event)"
          />
        </div>
        <div class="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <!-- Add-label row: a color swatch (opens the picker) + a name input. -->
          <div
            v-if="addingLabel"
            ref="labelAddRowRef"
            class="relative flex h-10 min-h-10 shrink-0 items-center rounded-lg bg-tertiary-background pl-10 pr-4 ring-1 ring-inset ring-azure-600"
          >
            <button
              data-swatch-trigger
              type="button"
              class="absolute left-4 top-1/2 size-3.5 -translate-y-1/2 rounded-full ring-1 ring-inset ring-white/30"
              :style="{ backgroundColor: newLabelDot }"
              aria-label="Pick color"
              @click.stop="openSwatchForNew"
            />
            <input
              ref="newLabelInputRef"
              v-model="newLabelName"
              type="text"
              placeholder="New label"
              :maxlength="MAX_TAG_LENGTH"
              class="min-w-0 flex-1 bg-transparent text-sm leading-normal text-base-foreground placeholder:text-muted-foreground focus:outline-none"
              @keydown.stop
              @keydown.enter="commitAddLabel"
              @keydown.esc="cancelAddLabel"
            />
            <button
              type="button"
              class="flex size-5 shrink-0 items-center justify-center text-muted-foreground hover:text-base-foreground"
              aria-label="Cancel adding label"
              @click="cancelAddLabel"
            >
              <X class="size-4" :stroke-width="1.5" />
            </button>
          </div>

          <div
            v-for="(label, i) in labels"
            :key="label.id"
            :draggable="labelSort === 'custom' && renamingLabel !== label.id"
            class="shrink-0 rounded-lg border-t-2 transition-colors"
            :class="[
              labelDragOver === i && labelDragFrom !== null && labelDragFrom !== i
                ? 'border-azure-600'
                : 'border-transparent',
              labelDragFrom === i && 'opacity-50',
            ]"
            @dragstart="onLabelDragStart(i, $event)"
            @dragover.prevent="onLabelDragOver(i)"
            @drop="onLabelDrop(i)"
            @dragend="onLabelDragEnd"
          >
            <!-- Inline rename (azure ring + pre-selected text), same affordance as
                 tag rename. The dot stays so you keep the color while retyping. -->
            <div
              v-if="renamingLabel === label.id"
              class="relative flex h-10 min-h-10 items-center rounded-lg bg-tertiary-background pl-10 pr-4 ring-1 ring-inset ring-azure-600"
            >
              <span
                class="pointer-events-none absolute left-4 top-1/2 size-3 -translate-y-1/2 rounded-full"
                :style="{ backgroundColor: label.dot }"
              />
              <input
                :ref="setRenameLabelInput"
                v-model="renameLabelValue"
                type="text"
                :maxlength="MAX_TAG_LENGTH"
                class="min-w-0 flex-1 bg-transparent text-sm leading-normal text-base-foreground focus:outline-none"
                @keydown.stop
                @keydown.enter="commitRenameLabel"
                @keydown.esc="cancelRenameLabel"
                @blur="commitRenameLabel"
              />
            </div>
            <NavItem
              v-else
              :label="label.name"
              :dot="label.dot"
              :count="labelCounts[label.name]"
              :selected="selectedLabels.has(label.name)"
              indent
              @click="emit('select-label', label.name, $event)"
              @dblclick="beginRenameLabel(label)"
              @contextmenu="onLabelContextMenu(label, $event)"
            />
          </div>
        </div>
      </div>

      <!-- Bottom nav -->
      <div class="flex flex-col gap-1">
        <NavItem label="Help" :icon="CircleHelp" />
      </div>
    </div>

    <Teleport to="body">
      <TagContextMenu
        v-if="tagMenu"
        :x="tagMenu.x"
        :y="tagMenu.y"
        :multiple="tagMenu.multiple"
        @rename="startRename"
        @delete="onDeleteTag"
        @delete-selected="onDeleteSelectedTags"
        @close="tagMenu = null"
      />
      <!-- Labels: Rename · Change color · Delete. -->
      <TagContextMenu
        v-if="labelMenu"
        :x="labelMenu.x"
        :y="labelMenu.y"
        :multiple="false"
        noun="label"
        recolor
        @rename="startRenameLabel"
        @recolor="startRecolorLabel"
        @delete="onDeleteLabel"
        @close="labelMenu = null"
      />
      <!-- Swatch picker (add row's color button + "Change color"). -->
      <div
        v-if="swatchPicker"
        data-swatch-popover
        class="fixed z-50 rounded-lg border border-border-default bg-base-background shadow-[0px_2px_12px_0px_rgba(0,0,0,0.6)]"
        :style="{ left: `${swatchPicker.x}px`, top: `${swatchPicker.y}px` }"
      >
        <LabelSwatchGrid :current="swatchPicker.current" @select="pickSwatch" />
      </div>
    </Teleport>

    <ConfirmDialog
      :open="!!tagDelete"
      :title="
        tagDelete?.bulk
          ? `Delete ${tagDelete.count} ${tagDelete.count === 1 ? 'tag' : 'tags'}?`
          : `Delete tag “${tagDelete?.tag}”?`
      "
      :description="
        tagDelete?.bulk
          ? `The selected ${tagDelete.count === 1 ? 'tag' : 'tags'} will be removed from every asset they're on. This can't be undone.`
          : `“${tagDelete?.tag}” will be removed from ${tagDelete?.count} ${tagDelete?.count === 1 ? 'asset' : 'assets'}. This can't be undone.`
      "
      destructive
      confirm-label="Delete"
      @update:open="(v: boolean) => { if (!v) tagDelete = null }"
      @confirm="confirmTagDelete"
    />

    <ConfirmDialog
      :open="!!labelDelete"
      :title="`Delete label “${labelDelete?.name}”?`"
      :description="`“${labelDelete?.name}” will be removed from ${labelDelete?.count} ${labelDelete?.count === 1 ? 'asset' : 'assets'}. This can't be undone.`"
      destructive
      confirm-label="Delete"
      @update:open="(v: boolean) => { if (!v) labelDelete = null }"
      @confirm="confirmLabelDelete"
    />
  </aside>
</template>
