<script lang="ts">
import { defineComponent } from "vue";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import JournalEntryList from "../journals/JournalEntryList.vue";
import type { DayRecord, JournalConfiguration } from "../../../../shared/types";

export default defineComponent({
	name: "JournalDetailView",
	components: { Button, JournalEntryList },
	props: {
		journalId: { type: String, required: true },
	},
	data() {
		return {
			journal: null as JournalConfiguration | null,
			entries: [] as DayRecord[],
			loading: false,
			error: null as string | null,
		};
	},
	watch: {
		journalId: {
			immediate: true,
			handler() {
				this.loadJournal();
			},
		},
	},
	methods: {
		async loadJournal() {
			this.loading = true;
			this.journal = null;
			this.error = null;
			try {
				this.journal = await trpc.getJournalConfig.query({
					journalId: this.journalId,
				});
				// Entries are a placeholder for now and will be fetched from
				// the backend once a listing endpoint exists.
				this.entries = [];
			} catch (error) {
				this.error =
					error instanceof Error ? error.message : String(error);
			} finally {
				this.loading = false;
			}
		},
		backToJournals() {
			this.$router.push({ name: "entries" });
		},
	},
});
</script>

<template>
	<section class="mx-auto flex w-full max-w-3xl flex-col gap-6">
		<p v-if="loading" class="text-sm text-slate-400">Loading journal…</p>

		<div v-else-if="error"
			class="flex flex-col gap-4 rounded-xl border border-rose-800/60 bg-rose-950/30 p-5">
			<p class="text-sm text-rose-300">{{ error }}</p>
			<Button variant="outline" class="self-start" @click="backToJournals">
				Back to journals
			</Button>
		</div>

		<JournalEntryList
			v-else-if="journal"
			:journal="journal"
			:entries="entries"
			@back="backToJournals"
		/>
	</section>
</template>