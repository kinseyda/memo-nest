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
	emits: ["back", "delete"],
	methods: {
		back() {
			this.$emit("back");
		},
		handleDelete(entry: DayRecordPayload) {
			this.$emit("delete", entry);
		},
	},
});
</script>

<template>
	<div class="flex flex-col gap-4">
		<div class="row-between">
			<div>
				<h2 class="heading">{{ journal.name }}</h2>
				<p class="muted mt-1">
					{{ entries.length }} {{ entries.length === 1 ? "entry" : "entries" }}
				</p>
			</div>
			<Button variant="outline" @click="back">Back to journals</Button>
		</div>

		<p v-if="entries.length === 0" class="muted">
			No entries yet.
		</p>

		<ul v-else class="flex flex-col gap-2">
			<li v-for="entry in entries" :key="entry.id"
				class="panel--row">
				<RouterLink :to="{ name: 'journalEntryDetail', params: { dayRecordId: entry.id } }"
					class="flex flex-1 items-center gap-3 no-underline hover:text-primary">
					<span class="text-sm text-foreground">{{ entry.fileName }}</span>
					<span class="text-xs text-muted-foreground">ID: {{ entry.id }}</span>
				</RouterLink>
				<Button variant="destructive" @click.stop="handleDelete(entry)">
					Delete
				</Button>
			</li>
		</ul>
	</div>
</template>