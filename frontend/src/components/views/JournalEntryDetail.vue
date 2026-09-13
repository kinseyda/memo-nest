<script lang="ts">
import { defineComponent } from "vue";
import * as repository from "@/lib/repository";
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
				const result = await repository.getDayRecordById({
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
				await repository.deleteDayRecord({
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
	<section class="page">
		<p v-if="loading" class="muted">Loading entry…</p>

		<div v-else-if="error" class="panel--error">
			<p class="text-sm text-rose-300">{{ error }}</p>
			<Button variant="outline" class="self-start" @click="backToJournal">
				Back to journal
			</Button>
		</div>

		<div v-else-if="record && journal" class="flex flex-col gap-4">
			<div class="row-between">
				<h2 class="heading">{{ journal.name }}</h2>
				<div class="flex items-center gap-2">
					<Button variant="destructive" @click="deleteEntry">
						Delete
					</Button>
					<Button variant="outline" @click="backToJournal">
						Back to journal
					</Button>
				</div>
			</div>

			<p class="muted">ID: {{ record.id }}</p>
			<p class="muted">Date: {{ record.date }}</p>

			<div class="flex flex-col gap-3">
				<h3 class="heading text-slate-200">Daily Form</h3>
				<pre class="code-block">{{ formatJson(record.dailyFormEntry) }}</pre>

				<h3 class="heading text-slate-200">Quick Forms</h3>
				<div v-if="record.quickFormEntries.length === 0" class="muted">
					No quick form entries.
				</div>
				<div v-else class="flex flex-col gap-3">
					<pre
						v-for="entry in record.quickFormEntries"
						:key="entry.id"
						class="code-block"
					>{{ formatJson(entry) }}</pre>
				</div>
			</div>
		</div>
	</section>
</template>
