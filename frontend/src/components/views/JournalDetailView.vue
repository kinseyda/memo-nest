<script lang="ts">
import { defineComponent } from "vue";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import JournalEntryList from "../journals/JournalEntryList.vue";
import type { DayRecord, DayRecordPayload, JournalConfiguration } from "../../../../shared/types";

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
				this.journal = await trpc.getJournalConfig.query({
					journalId: this.journalId,
				});
				this.entries = await trpc.listDayRecords.query({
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
			async storePlaceholderEntry() {
				if (!this.journal) return;
				this.loading = true;
				this.error = null;
				try {
					const today = new Date();
					const yyyy = today.getFullYear();
					const mm = String(today.getMonth() + 1).padStart(2, "0");
					const dd = String(today.getDate()).padStart(2, "0");
					const dateStr = `${yyyy}-${mm}-${dd}`;
					await trpc.storeDayRecord.mutate({
						journalId: this.journalId,
						dayRecord: {
							id: crypto.randomUUID(),
							date: dateStr,
							dailyFormEntry: {
								id: crypto.randomUUID(),
								formId: this.journal.dailyFormConfiguration.id,
								fieldValues: [],
							},
							quickFormEntries: [],
						},
					});
					this.$emit("entry-stored");
					await this.loadJournal();
				} catch (error) {
					this.error =
						error instanceof Error ? error.message : String(error);
				} finally {
				this.loading = false;
			}
		},
		async deleteEntry(entry: DayRecordPayload) {
			if (!this.journal) return;
			this.loading = true;
			this.error = null;
			try {
				await trpc.deleteDayRecord.mutate({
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
			@delete="deleteEntry"
		/>

		<div v-if="journal" class="flex justify-end">
			<Button variant="outline" @click="storePlaceholderEntry">
				Add Today's Entry
			</Button>
		</div>
	</section>
</template>