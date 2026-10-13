<script lang="ts">
import { defineComponent } from "vue";
import { errorMessage } from "@/lib/errors";
import * as repository from "@/lib/repository";
import { Button } from "@/components/ui/button";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ChevronLeft, ChevronRight, X } from "@lucide/vue";
import EntryFieldRow from "../journals/EntryFieldRow.vue";
import FloatingActionButton from "@/components/FloatingActionButton.vue";
import LoadingState from "@/components/LoadingState.vue";
import ErrorState from "@/components/ErrorState.vue";
import EmptyState from "@/components/EmptyState.vue";
import PageTransition from "@/components/PageTransition.vue";
import FadeTransition from "@/components/FadeTransition.vue";
import type {
	DayRecord,
	DayRecordListItem,
	JournalConfiguration,
} from "@shared/types";

export default defineComponent({
	name: "JournalEntryDetailView",
	components: {
		Button,
		AlertDialog,
		AlertDialogAction,
		AlertDialogCancel,
		AlertDialogContent,
		AlertDialogDescription,
		AlertDialogFooter,
		AlertDialogHeader,
		AlertDialogTitle,
		ChevronLeft,
		ChevronRight,
		X,
		EntryFieldRow,
		FloatingActionButton,
		LoadingState,
		ErrorState,
		EmptyState,
		PageTransition,
		FadeTransition,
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
			// Deletion is irreversible, so the button only arms the dialog and the
			// dialog's action performs the delete. Tracked separately from
			// loading, which would unmount the dialog mid-request.
			deleteOpen: false,
			deleting: false,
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
			this.deleteOpen = false;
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
		askDelete() {
			this.deleteOpen = true;
		},
		closeDelete() {
			this.deleteOpen = false;
		},
		async deleteEntry() {
			// A second click while the request is in flight would re-issue the
			// delete against a record that is already gone.
			if (!this.record || this.deleting) return;
			this.deleting = true;
			this.error = null;
			try {
				await repository.deleteDayRecord({
					dayRecordId: this.record.id,
				});
				this.backToJournal();
			} catch (error) {
				this.error = errorMessage(error);
				// Drop the dialog so the error state behind it is readable.
				this.deleteOpen = false;
			} finally {
				this.deleting = false;
			}
		},
	},
});
</script>

<template>
	<PageTransition class="page">
		<template v-if="loading">
			<FadeTransition>
				<LoadingState text="Loading entry…" />
			</FadeTransition>
		</template>

		<template v-else-if="error">
			<FadeTransition>
				<ErrorState
					:error="error"
					action-label="Back to journal"
					@action="backToJournal"
				/>
			</FadeTransition>
		</template>

		<template v-else-if="record && journal">
			<FadeTransition>
			<!-- pb-24 reserves the band the back FAB occupies (2rem offset plus
			     its 4rem height) so the last content can always be scrolled clear
			     of it instead of being permanently covered. -->
			<div class="flex flex-col gap-4 pb-24">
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
				<Button variant="destructive" @click="askDelete"> Delete </Button>
			</div>

			<p class="muted">Date: {{ record.date }}</p>

			<div class="flex flex-col gap-3">
				<h3 class="heading">Daily Form</h3>
				<EmptyState v-if="!record.dailyFormEntry" text="No daily entry yet." />
				<FadeTransition v-else>
					<div class="panel flex flex-col gap-8">
						<EntryFieldRow
							v-for="submission in record.dailyFormEntry.submissions"
							:key="submission.id"
							:submission="submission"
						/>
					</div>
				</FadeTransition>

				<h3 class="heading">Quick Forms</h3>
				<EmptyState
					v-if="record.quickFormEntries.length === 0"
					text="No quick form entries."
				/>
				<div v-else class="flex flex-col gap-3">
					<FadeTransition
						v-for="(entry, index) in record.quickFormEntries"
						:key="entry.id"
						:index="index"
					>
						<div class="panel flex flex-col gap-8">
							<EntryFieldRow
								v-for="submission in entry.submissions"
								:key="submission.id"
								:submission="submission"
							/>
						</div>
					</FadeTransition>
				</div>
			</div>
		</div>
		</FadeTransition>
		</template>

		<!-- Anchored to the layout's content container through PageTransition's
		     overlay slot, so the button sits outside the animated section whose
		     transform would otherwise become its containing block. -->
		<template #overlay>
			<FloatingActionButton
				v-if="record && journal"
				position="left"
				label="Back to journal"
				@click="backToJournal"
			>
				<X class="size-8" />
			</FloatingActionButton>
		</template>

		<AlertDialog :open="deleteOpen" @update:open="closeDelete">
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle
						>Delete the entry for {{ record?.date }}?</AlertDialogTitle
					>
					<AlertDialogDescription>
						This will permanently delete the day record and its form
						submissions.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Cancel</AlertDialogCancel>
					<AlertDialogAction :disabled="deleting" @click="deleteEntry">
						{{ deleting ? "Deleting…" : "Delete" }}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	</PageTransition>
</template>
