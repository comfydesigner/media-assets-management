<script setup lang="ts">
// Date-range calendar — reka-ui's RangeCalendar primitive (the same one shadcn-vue
// wraps), restyled to the app's tokens. Two months side by side; click a start
// then an end day to pick a range. Emits the reka `DateRange` ({ start, end }).
import {
  type DateRange,
  RangeCalendarCell,
  RangeCalendarCellTrigger,
  RangeCalendarGrid,
  RangeCalendarGridBody,
  RangeCalendarGridHead,
  RangeCalendarGridRow,
  RangeCalendarHeadCell,
  RangeCalendarHeading,
  RangeCalendarNext,
  RangeCalendarPrev,
  RangeCalendarRoot,
} from 'reka-ui'
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'

// Uncontrolled — reka drives the two-click start→end selection internally; we just
// react to updates and emit `complete` once BOTH ends are picked. (Uncontrolled
// avoids the fussy reka/@internationalized DateRange union typing on a v-model.)
const emit = defineEmits<{ complete: [range: DateRange] }>()
function onRangeUpdate(value: DateRange | undefined) {
  if (value?.start && value?.end) emit('complete', value)
}

const navBtn =
  'flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary-background hover:text-base-foreground'
// Day cell: range fill via `data-selected` (secondary), solid azure ends, today ring.
const cellTrigger = [
  'relative flex size-8 items-center justify-center rounded-md text-sm tabular-nums text-base-foreground transition-colors',
  'hover:bg-secondary-background',
  'data-[outside-view]:text-muted-foreground/40',
  'data-[disabled]:pointer-events-none data-[disabled]:opacity-40',
  'data-[selected]:bg-secondary-background',
  'data-[highlighted]:bg-secondary-background',
  'data-[selection-start]:bg-azure-600 data-[selection-start]:text-white data-[selection-start]:hover:bg-azure-600',
  'data-[selection-end]:bg-azure-600 data-[selection-end]:text-white data-[selection-end]:hover:bg-azure-600',
  'data-[today]:font-semibold data-[today]:ring-1 data-[today]:ring-inset data-[today]:ring-border-default',
].join(' ')
</script>

<template>
  <RangeCalendarRoot
    v-slot="{ grid }"
    :number-of-months="2"
    fixed-weeks
    class="relative mx-auto w-fit select-none p-1 text-base-foreground"
    @update:model-value="onRangeUpdate"
  >
    <!-- Prev/Next pinned to the top corners so they share the month-caption row
         (shadcn-style), instead of living on their own row above the calendar. h-7
         matches the caption height below so the chevrons line up with it. -->
    <RangeCalendarPrev :class="[navBtn, 'absolute left-1 top-1 z-10']">
      <ChevronLeft class="size-4" :stroke-width="1.5" />
    </RangeCalendarPrev>
    <RangeCalendarNext :class="[navBtn, 'absolute right-1 top-1 z-10']">
      <ChevronRight class="size-4" :stroke-width="1.5" />
    </RangeCalendarNext>

    <div class="flex gap-4">
      <!-- Per-month column: caption ABOVE the weekday row. The caption is a sibling
           of the <table> grid (not nested inside it, which the browser reorders). -->
      <div v-for="month in grid" :key="month.value.toString()">
        <RangeCalendarHeading
          class="mb-2 flex h-7 items-center justify-center text-sm font-medium"
          :data-month="month.value.toString()"
        >
          {{ month.value.toDate('UTC').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }) }}
        </RangeCalendarHeading>
        <RangeCalendarGrid class="border-collapse">
          <RangeCalendarGridHead>
            <RangeCalendarGridRow class="mb-1 flex">
              <!-- Weekday labels derived from the first displayed week's actual dates
                   (not reka's `weekDays` slot, which returned garbled strings) so they
                   always match reka's real column order. Same format helper the month
                   caption uses. -->
              <RangeCalendarHeadCell
                v-for="date in month.rows[0]"
                :key="date.toString()"
                class="w-8 text-center text-xs font-normal text-muted-foreground"
              >
                {{ date.toDate('UTC').toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }).slice(0, 2) }}
              </RangeCalendarHeadCell>
            </RangeCalendarGridRow>
          </RangeCalendarGridHead>
          <RangeCalendarGridBody>
            <RangeCalendarGridRow
              v-for="(weekDates, i) in month.rows"
              :key="`week-${i}`"
              class="flex"
            >
              <RangeCalendarCell
                v-for="weekDate in weekDates"
                :key="weekDate.toString()"
                :date="weekDate"
                class="p-0"
              >
                <RangeCalendarCellTrigger :day="weekDate" :month="month.value" :class="cellTrigger" />
              </RangeCalendarCell>
            </RangeCalendarGridRow>
          </RangeCalendarGridBody>
        </RangeCalendarGrid>
      </div>
    </div>
  </RangeCalendarRoot>
</template>
