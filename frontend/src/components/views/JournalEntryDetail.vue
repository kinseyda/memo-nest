<script lang="ts">
import { defineComponent } from "vue";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import type { DayRecord, JournalConfiguration } from "../../../../shared/types";

export default defineComponent({
	name: "JournalEntryDetail",
	components: { Button },
	props: {
		dayRecordId: { type: String, required: true },
	},
	data() {
		return {
			record: null as DayRecord | null,
			journal: null as JournalConfiguration | null,
			loading: false,
			error: null as string | null,
		};
	},
	watch: {
		dayRecordId: {
			immediate: true,
			handler() {
				this.loadEntry();
			},
		},
	},
	methods: {
		async loadEntry() {
			this.loading = true;
			this.record = null;
			this.journal = null;
			this.error = null;
			try {
				const result = await trpc.getDayRecordById.query({
					dayRecordId: this.dayRecordId,
				});
				this.record = result.record;
				this.journal = result.journal;
			} catch (error) {
				this.error =
					error instanceof Error ? error.message : String(error);
			} finally {
				this.loading = false;
			}
		},
		backToJournal() {
			this.$router.push({ name: "journalEntries" });
		},
		formatJson(value: unknown): string {
			return JSON.stringify(value, null, 2);
		},
		async deleteEntry() {
			if (!this.record) return;
			this.loading = true;
			this.error = null;
			try {
				await trpc.deleteDayRecord.mutate({
					dayRecordId: this.record.id,
				});
				this.backToJournal();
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
		<p v-if="loading" class="text-sm text-slate-400">Loading entry…</p>

		<div v-else-if="error" class="flex flex-col gap-4 rounded-xl border border-rose-800/60 bg-rose-950/30 p-5">
			<p class="text-sm text-rose-300">{{ error }}</p>
			<Button variant="outline" class="self-start" @click="backToJournal">
				Back to journal
			</Button>
		</div>

		<div v-else-if="record && journal" class="flex flex-col gap-4">
			<div class="flex items-center justify-between">
				<h2 class="font-semibold text-slate-100">{{ journal.name }}</h2>
				<div class="flex items-center gap-2">
					<Button variant="destructive" @click="deleteEntry">
						Delete
					</Button>
					<Button variant="outline" @click="backToJournal">
						Back to journal
					</Button>
				</div>
			</div>

			<p class="text-sm text-slate-400">ID: {{ record.id }}</p>
			<p class="text-sm text-slate-400">Date: {{ record.date }}</p>

			<div class="flex flex-col gap-3">
				<h3 class="font-semibold text-slate-200">Daily Form</h3>
				<pre class="overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs text-slate-300">{{ formatJson(record.dailyFormEntry) }}</pre>

				<h3 class="font-semibold text-slate-200">Quick Forms</h3>
				<div v-if="record.quickFormEntries.length === 0" class="text-sm text-slate-400">
					No quick form entries.
				</div>
				<div v-else class="flex flex-col gap-3">
					<pre
						v-for="entry in record.quickFormEntries"
						:key="entry.id"
						class="overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs text-slate-300"
					>{{ formatJson(entry) }}</pre>
				</div>
			</div>
		</div>
	</section>
</template>
