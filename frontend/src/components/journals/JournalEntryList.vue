<script lang="ts">
import { defineComponent } from "vue";
import { Button } from "@/components/ui/button";
import type { DayRecord, JournalConfiguration } from "../../../../shared/types";

export default defineComponent({
	name: "JournalEntryList",
	components: { Button },
	props: {
		journal: {
			type: Object as () => JournalConfiguration,
			required: true,
		},
		entries: {
			type: Array as () => DayRecord[],
			default: () => [],
		},
	},
	emits: ["back"],
	methods: {
		back() {
			this.$emit("back");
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
	</div>
</template>