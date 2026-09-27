<script lang="ts">
import { defineComponent } from "vue";
import { errorMessage } from "@/lib/errors";
import * as repository from "@/lib/repository";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "@lucide/vue";
import EntryFieldRow from "../journals/EntryFieldRow.vue";
import LoadingState from "@/components/LoadingState.vue";
import ErrorState from "@/components/ErrorState.vue";
import EmptyState from "@/components/EmptyState.vue";
import type {
	DayRecord,
	DayRecordListItem,
	JournalConfiguration,
} from "@shared/types";

export default defineComponent({
	name: "JournalEntryDetailView",
	components: {
		Button,
		ChevronLeft,
		ChevronRight,
		EntryFieldRow,
		LoadingState,
		ErrorState,
		EmptyState,
	},
	props: {
		dayRecordId: { type: String, required: true },
		journalId: { type: String, required: true },
	},
	data() {
		return {
			record: null as DayRecord | null,
			journal: null as JournalConfiguration | null,
			// The journal's day records in date order, which is what says which
			// records sit either side of the one on screen.
			entries: [] as DayRecordListItem[],
			loading: false,
			error: null as string | null,
		};
	},
	computed: {
		previousRecord(): DayRecordListItem | null {
			return this.neighbour(-1);
		},
		nextRecord(): DayRecordListItem | null {
			return this.neighbour(1);
		},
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
		// The entry on one side of the record being viewed, or null at either
		// end of the journal. A record missing from the list (just written
		// elsewhere) has no reachable neighbour.
		neighbour(offset: number): DayRecordListItem | null {
			if (!this.record) return null;
			const index = this.entries.findIndex(
				(entry) => entry.id === this.record?.id,
			);
			if (index === -1) return null;
			return this.entries[index + offset] ?? null;
		},
		async loadEntry() {
			this.loading = true;
			this.record = null;
			this.journal = null;
			this.entries = [];
			this.error = null;
			try {
				// journalId scopes the lookup to the journal being browsed, so
				// the server reads one journal's records instead of all of them.
				// The list rides along with it: the reads are independent, so
				// httpBatchLink sends them in one round-trip.
				const [result, entries] = await Promise.all([
					repository.getDayRecordById({
						dayRecordId: this.dayRecordId,
						journalId: this.journalId,
					}),
					repository.listDayRecords({ journalId: this.journalId }),
				]);
				this.record = result.record;
				this.journal = result.journal;
				this.entries = entries;
			} catch (error) {
				this.error = errorMessage(error);
			} finally {
				this.loading = false;
			}
		},
		openRecord(entry: DayRecordListItem | null) {
			if (!entry) return;
			this.$router.push({
				name: "journalEntryDetail",
				params: { journalId: this.journalId, dayRecordId: entry.id },
			});
		},
		backToJournal() {
			// The route needs the journalId to land back on the entries list; if
			// the journal never loaded, fall back to the journals grid so the
			// route can't be left dangling. all=1 keeps that fallback on the grid
			// instead of resuming into the remembered journal.
			this.$router.push(
				this.journal
					? {
							name: "journalEntries",
							params: { journalId: this.journal.id },
						}
					: { name: "entries", query: { all: "1" } },
			);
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
				this.error = errorMessage(error);
			} finally {
				this.loading = false;
			}
		},
	},
});
</script>

<template>
	<section class="page">
		<LoadingState v-if="loading" text="Loading entry…" />

		<ErrorState
			v-else-if="error"
			:error="error"
			action-label="Back to journal"
			@action="backToJournal"
		/>

		<div v-else-if="record && journal" class="flex flex-col gap-4">
			<div class="row-between">
				<Button
					variant="outline"
					:disabled="!previousRecord"
					@click="openRecord(previousRecord)"
				>
					<ChevronLeft class="size-4" />
					Previous
				</Button>
				<Button
					variant="outline"
					:disabled="!nextRecord"
					@click="openRecord(nextRecord)"
				>
					Next
					<ChevronRight class="size-4" />
				</Button>
			</div>

			<div class="row-between">
				<h2 class="heading">{{ journal.name }}</h2>
				<div class="flex items-center gap-2">
					<Button variant="destructive" @click="deleteEntry"> Delete </Button>
					<Button variant="outline" @click="backToJournal">
						Back to journal
					</Button>
				</div>
			</div>

			<p class="muted">Date: {{ record.date }}</p>

			<div class="flex flex-col gap-3">
				<h3 class="heading">Daily Form</h3>
				<EmptyState v-if="!record.dailyFormEntry" text="No daily entry yet." />
				<div v-else class="panel flex flex-col gap-2">
					<EntryFieldRow
						v-for="submission in record.dailyFormEntry.submissions"
						:key="submission.id"
						:submission="submission"
					/>
				</div>

				<h3 class="heading">Quick Forms</h3>
				<EmptyState
					v-if="record.quickFormEntries.length === 0"
					text="No quick form entries."
				/>
				<div v-else class="flex flex-col gap-3">
					<div
						v-for="entry in record.quickFormEntries"
						:key="entry.id"
						class="panel flex flex-col gap-2"
					>
						<EntryFieldRow
							v-for="submission in entry.submissions"
							:key="submission.id"
							:submission="submission"
						/>
					</div>
				</div>
			</div>
		</div>
	</section>
</template>
