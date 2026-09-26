<script lang="ts">
import { defineComponent } from "vue";
import { Button } from "@/components/ui/button";
import SelectableCard from "@/components/journals/SelectableCard.vue";
import EmptyState from "@/components/EmptyState.vue";
import type { DayRecordListItem, JournalConfiguration } from "@shared/types";

export default defineComponent({
	name: "JournalEntryList",
	components: { Button, SelectableCard, EmptyState },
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
	methods: {
		openEntry(entry: DayRecordListItem) {
			// journalId is passed explicitly: the detail view uses it to scope the
			// record lookup to this journal.
			this.$router.push({
				name: "journalEntryDetail",
				params: { journalId: this.journal.id, dayRecordId: entry.id },
			});
		},
		handleDelete(entry: DayRecordListItem) {
			this.$emit("delete", entry);
		},
	},
});
</script>

<template>
	<EmptyState v-if="entries.length === 0" text="No entries yet." />

	<!-- pb-24 reserves the band the form FABs occupy (2rem offset plus their
	     4rem height) so the last rows can always be scrolled clear of them
	     instead of being permanently covered. -->
	<ul v-else class="flex flex-col gap-2 pb-24">
		<SelectableCard
			v-for="entry in entries"
			:key="entry.id"
			as="li"
			variant="row"
			@select="openEntry(entry)"
		>
			<span class="text-sm text-foreground">{{ entry.date }}</span>

			<span
				v-if="entry.summary"
				class="min-w-0 flex-1 truncate text-sm text-muted-foreground"
			>
				{{ entry.summary }}
			</span>

			<Button
				variant="destructive"
				@click.stop="handleDelete(entry)"
				@keydown.stop
			>
				Delete
			</Button>
		</SelectableCard>
	</ul>
</template>
