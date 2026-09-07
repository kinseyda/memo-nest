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
		<div class="flex items-center justify-between gap-4">
			<div>
				<h2 class="font-semibold text-slate-100">{{ journal.name }}</h2>
				<p class="mt-1 text-sm text-slate-400">
					{{ entries.length }} {{ entries.length === 1 ? "entry" : "entries" }}
				</p>
			</div>
			<Button variant="outline" @click="back">Back to journals</Button>
		</div>

		<p v-if="entries.length === 0" class="text-sm text-slate-400">
			No entries yet.
		</p>

		<ul v-else class="flex flex-col gap-2">
			<li v-for="entry in entries" :key="entry.id"
				class="flex items-center gap-3 rounded-lg border border-slate-700/60 bg-slate-800/40 px-4 py-3">
				<RouterLink :to="{ name: 'journalEntryDetail', params: { dayRecordId: entry.id } }"
					class="flex flex-1 items-center gap-3 no-underline hover:text-sky-400">
					<span class="text-sm text-slate-300">{{ entry.fileName }}</span>
					<span class="text-xs text-slate-500">ID: {{ entry.id }}</span>
				</RouterLink>
				<Button variant="destructive" @click.stop="handleDelete(entry)">
					Delete
				</Button>
			</li>
		</ul>
	</div>
</template>