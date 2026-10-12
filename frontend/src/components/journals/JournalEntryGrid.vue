<script lang="ts">
import { defineComponent } from "vue";
import EmptyState from "@/components/EmptyState.vue";
import { moodColor } from "@/lib/moodColor";
import {
	MotionLi,
	HIDDEN,
	VISIBLE,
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
	components: { EmptyState, MotionLi },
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
		// The tile's slot in the stagger sequence. Routed through the seam's
		// helper so every grid cascades at the same rhythm and a disabled-
		// animations user gets the root's instant swap.
		tileTransition(index: number): Transition | undefined {
			return staggerTransition(index);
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
		// falls back to the theme's muted surface.
		tileStyle(entry: DayRecordListItem): Record<string, string> {
			const field = this.summaryMoodField;
			const mood = this.entryMood(entry);
			if (!field || mood === null) return {};
			return { backgroundColor: moodColor(mood, field.max) };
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
			:while-press="tilePress"
		>
			<button
				type="button"
				:aria-label="tileLabel(entry)"
				class="size-15 rounded-lg border border-border transition-[filter] duration-150 hover:brightness-110 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
				:class="entryMood(entry) === null ? 'bg-muted/40' : ''"
				:style="tileStyle(entry)"
				@click="openEntry(entry)"
			></button>
		</MotionLi>
	</ul>
</template>
