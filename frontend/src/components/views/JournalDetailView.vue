<script lang="ts">
import { defineComponent } from "vue";
import * as repository from "@/lib/repository";
import { syncEngine } from "@/lib/sync";
import { Button } from "@/components/ui/button";
import JournalEntryList from "../journals/JournalEntryList.vue";
import type { DayRecordPayload, JournalConfiguration } from "../../../../shared/types";

export default defineComponent({
	name: "JournalDetailView",
	components: { Button, JournalEntryList },
	props: {
		journalId: { type: String, required: true },
	},
		data() {
			return {
				journal: null as JournalConfiguration | null,
				entries: [] as DayRecordPayload[],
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
				// Converge with the server before reading the local store so
				// entries added elsewhere appear here; a no-op on the web.
				await syncEngine.syncNow();
				this.journal = await repository.getJournalConfig({
					journalId: this.journalId,
				});
				this.entries = await repository.listDayRecords({
					journalId: this.journalId,
				});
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
			openForm(entryType: "daily" | "quick") {
				this.$router.push({
					name: "journalForm",
					params: { journalId: this.journalId, entryType },
				});
			},
			async deleteEntry(entry: DayRecordPayload) {
			if (!this.journal) return;
			this.loading = true;
			this.error = null;
			try {
				await repository.deleteDayRecord({
					dayRecordId: entry.id,
				});
				this.entries = this.entries.filter((e) => e.id !== entry.id);
			} catch (error) {
				this.error =
					error instanceof Error ? error.message : String(error);
			} finally {
				this.loading = false;
			}
		},
	},
});
</script>

<template>
	<section class="page">
		<p v-if="loading" class="muted">Loading journal…</p>

		<div v-else-if="error" class="panel--error">
			<p>{{ error }}</p>
			<Button variant="outline" class="self-start" @click="backToJournals">
				Back to journals
			</Button>
		</div>

		<JournalEntryList
			v-else-if="journal"
			:journal="journal"
			:entries="entries"
			@back="backToJournals"
			@delete="deleteEntry"
		/>

		<div v-if="journal" class="flex justify-end gap-2">
			<Button variant="outline" @click="openForm('daily')">Daily</Button>
			<Button variant="outline" @click="openForm('quick')">Quick</Button>
		</div>
	</section>
</template>