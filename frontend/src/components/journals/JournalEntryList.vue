<script lang="ts">
import { defineComponent } from "vue";
import { RouterLink } from "vue-router";
import { Button } from "@/components/ui/button";
import type { DayRecordPayload, JournalConfiguration } from "../../../../shared/types";

export default defineComponent({
	name: "JournalEntryList",
	components: { Button, RouterLink },
	props: {
		journal: {
			type: Object as () => JournalConfiguration,
			required: true,
		},
		entries: {
			type: Array as () => DayRecordPayload[],
			default: () => [],
		},
	},
	emits: ["delete"],
	methods: {
		handleDelete(entry: DayRecordPayload) {
			this.$emit("delete", entry);
		},
	},
});
</script>

<template>
	<p v-if="entries.length === 0" class="muted">
		No entries yet.
	</p>

	<ul v-else class="flex flex-col gap-2">
		<li v-for="entry in entries" :key="entry.id"
			class="flex items-center gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3 transition duration-150 hover:border-primary/50 hover:bg-accent/30 hover:shadow-sm">
			<RouterLink :to="{ name: 'journalEntryDetail', params: { dayRecordId: entry.id } }"
				class="flex flex-1 items-center gap-3 no-underline hover:text-primary">
				<span class="text-sm text-foreground">{{ entry.date }}</span>

				<span v-if="entry.summary" class="min-w-0 flex-1 truncate text-sm text-muted-foreground">
					{{ entry.summary }}
				</span>
			</RouterLink>
			<Button variant="destructive" @click.stop="handleDelete(entry)">
				Delete
			</Button>
		</li>
	</ul>
</template>