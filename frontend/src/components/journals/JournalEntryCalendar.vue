<script lang="ts">
import { defineComponent } from "vue";
import EmptyState from "@/components/EmptyState.vue";
import { Button } from "@/components/ui/button";
import {
	entryTileBackgroundClass,
	entryTileLabel,
	entryTileStyle,
} from "@/lib/entryTile";
import {
	MotionDiv,
	HIDDEN,
	VISIBLE,
	SELECT_HOVER,
	SELECT_PRESS,
	staggerTransition,
} from "@/lib/motion";
import type { Transition } from "@/lib/motion";
import type {
	DayRecordListItem,
	JournalConfiguration,
} from "@shared/types";

// A calendar cell's record and its slot in the entrance stagger. The stagger
// follows the record's position in the entry list, so the cascade stays in date
// order across the grid rather than tracking the cell's column. Slots count
// back from the newest record, so the cascade starts at the most recent one.
interface CalendarCell {
	entry: DayRecordListItem;
	index: number;
}

interface CalendarWeek {
	key: string;
	cells: (CalendarCell | null)[];
}

// A month's block of week rows, oldest first, under a shared label.
interface CalendarMonth {
	key: string;
	label: string;
	weeks: CalendarWeek[];
}

const MONTH_LABELS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
];

// Parse a YYYY-MM-DD date string into a local-midnight Date. `new Date` would
// read the bare date as UTC and land on the previous local day for negative
// offsets, filing the record under the wrong weekday.
function parseLocalDate(value: string): Date {
	const [year, month, day] = value.split("-").map(Number);
	return new Date(year, month - 1, day);
}

function formatLocalDate(date: Date): string {
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

export default defineComponent({
	name: "JournalEntryCalendar",
	components: { Button, EmptyState, MotionDiv },
	props: {
		journal: {
			type: Object as () => JournalConfiguration,
			required: true,
		},
		entries: {
			type: Array as () => DayRecordListItem[],
			default: () => [],
		},
	},
	emits: ["delete"],
	computed: {
		// The weekday labels across the top row, Monday-first to match the
		// columns entries are filed under.
		weekdays(): string[] {
			return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
		},
		// Entrance pose shared with the rest of the app's surfaces.
		hidden() {
			return HIDDEN;
		},
		visible() {
			return VISIBLE;
		},
		// Press feedback shared with the other selectable surfaces.
		tilePress() {
			return SELECT_PRESS;
		},
		// Hover grow shared with the floating action button, so a tile scales in
		// place instead of repainting its fill.
		tileHover() {
			return SELECT_HOVER;
		},
		// Records grouped under their own calendar month, then under the
		// Monday-starting week they fall in, oldest first. A week straddling a
		// month boundary splits across the two months, so each day stays with
		// its month even though neither month's row is filled. Rows keep all
		// seven columns so each record stays filed under its own weekday
		// instead of sliding into a neighbour's column; weeks with no records
		// are omitted, so long gaps collapse rather than rendering blank rows.
		months(): CalendarMonth[] {
			const months = new Map<string, Map<string, (CalendarCell | null)[]>>();
			this.entries.forEach((entry, index) => {
				const date = parseLocalDate(entry.date);
				const monthKey = formatLocalDate(date).slice(0, 7);
				const weekday = (date.getDay() + 6) % 7;
				const monday = new Date(date);
				monday.setDate(date.getDate() - weekday);
				const mondayKey = formatLocalDate(monday);

				let weeks = months.get(monthKey);
				if (!weeks) {
					weeks = new Map();
					months.set(monthKey, weeks);
				}
				const cells =
					weeks.get(mondayKey) ?? new Array<CalendarCell | null>(7).fill(null);
				cells[weekday] = { entry, index };
				weeks.set(mondayKey, cells);
			});

			return [...months.entries()]
				.sort(([a], [b]) => a.localeCompare(b))
				.map(([key, weeks]) => {
					const first = parseLocalDate(`${key}-01`);
					return {
						key,
						label: `${MONTH_LABELS[first.getMonth()]} ${first.getFullYear()}`,
						weeks: [...weeks.entries()]
							.sort(([a], [b]) => a.localeCompare(b))
							.map(([mondayKey, cells]) => ({ key: mondayKey, cells })),
					};
				});
		},
	},
	methods: {
		// The tile's slot in the stagger sequence. Entries read oldest first, so
		// the slot counts back from the newest entry. Routed through the seam's
		// helper so every grid cascades at the same rhythm.
		tileTransition(index: number): Transition | undefined {
			return staggerTransition(this.entries.length - 1 - index);
		},
		openEntry(entry: DayRecordListItem) {
			this.$router.push({
				name: "journalEntryDetail",
				params: { journalId: this.journal.id, dayRecordId: entry.id },
			});
		},
		// Tile presentation lives in lib/entryTile so the calendar and grid
		// cannot drift apart.
		tileStyle(entry: DayRecordListItem): Record<string, string> {
			return entryTileStyle(entry);
		},
		tileBackgroundClass(entry: DayRecordListItem): string {
			return entryTileBackgroundClass(entry);
		},
		tileLabel(entry: DayRecordListItem): string {
			return entryTileLabel(entry);
		},
		// The day-of-month stamped faintly in the tile corner as a visual date
		// cue; the accessible date is already covered by the tile's label.
		dayOfMonth(entry: DayRecordListItem): number {
			return Number(entry.date.slice(8, 10));
		},
	},
});
</script>

<template>
	<EmptyState v-if="entries.length === 0" text="No entries yet." />

	<!-- pb-24 reserves the band the form FABs occupy so the last rows can be
	     scrolled clear of them. The capped, centred width keeps the seven
	     columns from stretching into oversized tiles on wide screens. -->
	<div v-else class="mx-auto w-full max-w-md pb-24">
		<section v-for="month in months" :key="month.key" class="mt-6 first:mt-0">
			<h3 class="mb-2 text-sm font-medium text-muted-foreground">
				{{ month.label }}
			</h3>

			<div class="grid grid-cols-7 gap-2">
				<span
					v-for="weekday in weekdays"
					:key="weekday"
					class="text-center text-xs font-medium text-muted-foreground"
				>
					{{ weekday }}
				</span>
			</div>

			<div
				v-for="week in month.weeks"
				:key="week.key"
				class="mt-2 grid grid-cols-7 gap-2"
			>
												<!-- The empty cell keeps its grid track so the records around a
			     missed day stay in their own weekday columns. Each branch is
			     keyed by its own identity (entry id vs. week + column) so a
			     placeholder turning into a tile unmounts and remounts instead
			     of patching a plain div into a motion component in place,
			     which leaves the patcher with a null element. -->
				<template
					v-for="(cell, column) in week.cells"
					:key="cell ? cell.entry.id : `empty-${week.key}-${column}`"
				>
					<div v-if="!cell" aria-hidden="true" class="aspect-square"></div>
					<MotionDiv
						v-else
						:initial="hidden"
						:animate="visible"
						:transition="tileTransition(cell.index)"
						:while-hover="tileHover"
						:while-press="tilePress"
					>
						<!-- The ghost variant would repaint the tile with a solid
						     accent on hover, so the tile restates its own shade;
						     the hover cue is the scale grow on the wrapper. -->
						<Button
							type="button"
							variant="ghost"
							:aria-label="tileLabel(cell.entry)"
							class="relative aspect-square h-auto w-full rounded-lg border border-border p-0"
							:class="tileBackgroundClass(cell.entry)"
							:style="tileStyle(cell.entry)"
							@click="openEntry(cell.entry)"
						>
							<!-- Faint corner date; the accessible date is announced
							     by the button's aria-label. -->
							<span
								aria-hidden="true"
								class="absolute top-1 left-1 text-[0.625rem] leading-none text-white dark:text-black"
							>
								{{ dayOfMonth(cell.entry) }}
							</span>
						</Button>
					</MotionDiv>
				</template>
			</div>
		</section>
	</div>
</template>
