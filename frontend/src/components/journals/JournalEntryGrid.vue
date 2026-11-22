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
	MotionLi,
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
		// Tile presentation lives in lib/entryTile so the grid and calendar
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
