<script lang="ts">
import { defineComponent } from "vue";
import EmptyState from "@/components/EmptyState.vue";
import { Button } from "@/components/ui/button";
import { moodColor } from "@/lib/moodColor";
import {
	MotionLi,
	HIDDEN,
	VISIBLE,
	SELECT_HOVER,
	SELECT_PRESS,
	staggerTransition,
} from "@/lib/motion";
import type { Transition } from "@/lib/motion";
import { FieldType } from "@shared/types";
import type {
	DayRecordListItem,
	JournalConfiguration,
	MoodFieldConfiguration,
} from "@shared/types";

export default defineComponent({
	name: "JournalEntryGrid",
	components: { Button, EmptyState, MotionLi },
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
		// Entrance pose shared with the rest of the app's surfaces.
		hidden() {
			return HIDDEN;
		},
		visible() {
			return VISIBLE;
		},
		// Press feedback shared with the other selectable surfaces (cards,
		// theme swatches): the same slight compress on release.
		tilePress() {
			return SELECT_PRESS;
		},
		// Hover grow shared with the floating action button, so a tile scales in
		// place instead of repainting its fill.
		tileHover() {
			return SELECT_HOVER;
		},
		// The journal's summary field, when it is a mood field. The tile derives
		// its colour from the entry's summary value, so it needs the scale that
		// value was rated against. Scanned daily form first, then quick, to match
		// the order recordSummary picks the summary field in; a non-mood summary
		// field means no tile is mood-coloured.
		summaryMoodField(): MoodFieldConfiguration | null {
			const forms = [
				this.journal.dailyFormConfiguration,
				this.journal.quickFormConfiguration,
			];
			for (const form of forms) {
				for (const group of form.groups) {
					for (const field of group.fields) {
						if (field.summary !== true) continue;
						return field.type === FieldType.Mood ? field : null;
					}
				}
			}
			return null;
		},
	},
	methods: {
		// The tile's slot in the stagger sequence. Entries read oldest first, so
		// the slot counts back from the newest entry and the cascade starts at
		// the most recent tile. Routed through the seam's helper so every grid
		// cascades at the same rhythm and a disabled-animations user gets the
		// root's instant swap.
		tileTransition(index: number): Transition | undefined {
			return staggerTransition(this.entries.length - 1 - index);
		},
		openEntry(entry: DayRecordListItem) {
			this.$router.push({
				name: "journalEntryDetail",
				params: { journalId: this.journal.id, dayRecordId: entry.id },
			});
		},
		// The entry's mood rating when its summary field is a mood field and the
		// summary value is a usable number, else null. A blank or non-numeric
		// summary carries no rating, mirroring MoodField's unanswered handling.
		entryMood(entry: DayRecordListItem): number | null {
			const field = this.summaryMoodField;
			if (!field || entry.summary === null) return null;
			const text = entry.summary.trim();
			if (text === "") return null;
			const value = Number(text);
			if (!Number.isFinite(value)) return null;
			return Math.min(Math.max(1, value), field.max);
		},
		// The tile carries no text; a mood summary shades it, everything else
		// falls back to the theme's muted surface. The colour rides as a custom
		// property so the tile's rest and hover states share one value.
		tileStyle(entry: DayRecordListItem): Record<string, string> {
			const field = this.summaryMoodField;
			const mood = this.entryMood(entry);
			if (!field || mood === null) return {};
			return { "--tile-bg": moodColor(mood, field.max) };
		},
		// The tile keeps its shade on hover, so the ghost variant's solid accent
		// hover is replaced by the tile's own colour; the hover cue is the scale
		// grow on the wrapper instead.
		tileBackgroundClass(entry: DayRecordListItem): string {
			return this.entryMood(entry) === null
				? "bg-muted/40 hover:bg-muted/40 dark:hover:bg-muted/40"
				: "bg-(--tile-bg) hover:bg-(--tile-bg) dark:hover:bg-(--tile-bg)";
		},
		// The colour alone is not announced by a screen reader, so the mood
		// reading is carried in the label.
		tileLabel(entry: DayRecordListItem): string {
			const field = this.summaryMoodField;
			const mood = this.entryMood(entry);
			if (!field || mood === null) return entry.date;
			return `${entry.date}, mood ${mood} of ${field.max}`;
		},
	},
});
</script>

<template>
	<EmptyState v-if="entries.length === 0" text="No entries yet." />

	<!-- pb-24 reserves the band the form FABs occupy so the last tiles can be
	     scrolled clear of them. Fixed-width columns keep rows aligned, and
	     justify-between spreads the columns across the full width. -->
	<ul
		v-else
		class="grid grid-cols-[repeat(auto-fit,calc(var(--spacing)*15))] justify-between gap-2 pb-24"
	>
		<MotionLi
			v-for="(entry, index) in entries"
			:key="entry.id"
			:initial="hidden"
			:animate="visible"
			:transition="tileTransition(index)"
			:while-hover="tileHover"
			:while-press="tilePress"
		>
			<!-- The ghost variant would repaint the tile with a solid accent on
			     hover, so the tile restates its own shade; the hover cue is the
			     scale grow on the wrapper. -->
			<Button
				type="button"
				variant="ghost"
				:aria-label="tileLabel(entry)"
				class="size-15 rounded-lg border border-border p-0"
				:class="tileBackgroundClass(entry)"
				:style="tileStyle(entry)"
				@click="openEntry(entry)"
			/>
		</MotionLi>
	</ul>
</template>
