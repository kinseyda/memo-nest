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
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
	ChevronLeft,
	ChevronRight,
	MoreVertical,
	Pencil,
	Trash2,
	X,
} from "@lucide/vue";
import EntryFieldRow from "../journals/EntryFieldRow.vue";
import FloatingActionButton from "@/components/FloatingActionButton.vue";
import { Spinner } from "@/components/ui/spinner";
import ErrorState from "@/components/ErrorState.vue";
import EmptyState from "@/components/EmptyState.vue";
import PageTransition from "@/components/PageTransition.vue";
import FadeTransition from "@/components/FadeTransition.vue";
import { findJournalForm } from "@shared/forms";
import type {
	DayRecord,
	DayRecordListItem,
	FormEntry,
	JournalConfiguration,
	QuickFormEntry,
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
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuItem,
		DropdownMenuTrigger,
		ChevronLeft,
		ChevronRight,
		MoreVertical,
		Pencil,
		Trash2,
		X,
		EntryFieldRow,
		FloatingActionButton,
		Spinner,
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
				const entries = await repository.listDayRecords({
					journalId: this.journalId,
				});
				const entry = entries.find((e) => e.id === this.dayRecordId);
				if (!entry) {
					throw new Error(
						`No day found with id ${this.dayRecordId} in journal ${this.journalId}`,
					);
				}
				const [record, journal] = await Promise.all([
					repository.getDayRecord({
						journalId: this.journalId,
						date: entry.date,
						id: entry.id,
					}),
					repository.getJournalConfig({ journalId: this.journalId }),
				]);
				this.record = record;
				this.journal = journal;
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
		editDailyEntry(entry: FormEntry) {
			if (!this.record) return;
			this.$router.push({
				name: "journalForm",
				params: {
					journalId: this.journalId,
					entryType: "daily",
					formId: entry.formId,
					date: this.record.date,
				},
			});
		},
		editQuickEntry(entry: QuickFormEntry) {
			if (!this.record) return;
			// The form reloads this quick entry by id and replaces it in place
			// when the edited values are submitted.
			this.$router.push({
				name: "journalForm",
				params: {
					journalId: this.journalId,
					entryType: "quick",
					formId: entry.formId,
					date: this.record.date,
				},
				query: { quickEntryId: entry.id },
			});
		},
		// An entry whose form was deleted stays readable through its snapshot,
		// but there is no live form to reopen it against.
		canEditDaily(entry: FormEntry): boolean {
			return this.journal !== null &&
				findJournalForm(this.journal, "daily", entry.formId) !== null;
		},
		canEditQuick(entry: QuickFormEntry): boolean {
			return this.journal !== null &&
				findJournalForm(this.journal, "quick", entry.formId) !== null;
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
			<div></div>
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
			<div class="row-between items-center gap-2">
				<Button
					variant="outline"
					size="icon"
					class="shrink-0"
					:disabled="!previousRecord"
					aria-label="Previous day"
					@click="openRecord(previousRecord)"
				>
					<ChevronLeft class="size-4" />
				</Button>
				<div class="relative flex min-w-0 flex-1 items-center justify-center">
					<!-- text-xs (1rem line box) above text-sm (1.25rem line box)
					     sums to the 2.25rem height of the icon buttons beside
					     them, so the row stays one button tall. -->
					<div class="flex flex-col items-center">
						<h2 class="heading text-xs text-muted-foreground">{{ journal.name }}</h2>
						<div class="relative">
							<span class="text-sm font-bold">{{ record.date }}</span>
							<DropdownMenu>
								<DropdownMenuTrigger as-child>
									<Button
										variant="ghost"
										size="icon-xs"
										class="absolute left-full ml-1 top-1/2 -translate-y-1/2"
										aria-label="Day actions"
										@click.stop
										@keydown.stop
									>
										<MoreVertical class="size-3" />
									</Button>
								</DropdownMenuTrigger>
								<DropdownMenuContent align="center">
									<DropdownMenuItem variant="destructive" @click="askDelete">
										<Trash2 />
										Delete
									</DropdownMenuItem>
								</DropdownMenuContent>
							</DropdownMenu>
						</div>
					</div>
				</div>
				<Button
					variant="outline"
					size="icon"
					class="shrink-0"
					:disabled="!nextRecord"
					aria-label="Next day"
					@click="openRecord(nextRecord)"
				>
					<ChevronRight class="size-4" />
				</Button>
			</div>

			<div class="flex flex-col gap-3">
				<h3 class="heading">Daily forms</h3>
				<EmptyState
					v-if="record.dailyFormEntries.length === 0"
					text="No daily entries yet."
				/>
				<div v-else class="flex flex-col gap-3">
					<FadeTransition
						v-for="(entry, index) in record.dailyFormEntries"
						:key="entry.id"
						:index="index"
					>
						<div class="panel flex flex-col gap-8">
							<div class="row-between gap-2">
								<p class="eyebrow">
									{{ entry.formConfiguration.name }}
								</p>
								<Button
									v-if="canEditDaily(entry)"
									variant="outline"
									size="sm"
									:aria-label="`Edit ${entry.formConfiguration.name}`"
									@click="editDailyEntry(entry)"
								>
									<Pencil class="size-4" />
									Edit
								</Button>
							</div>
							<EntryFieldRow
								v-for="submission in entry.submissions"
								:key="submission.id"
								:form-configuration="entry.formConfiguration"
								:submission="submission"
							/>
						</div>
					</FadeTransition>
				</div>

				<h3 class="heading">Quick forms</h3>
				<EmptyState
					v-if="record.quickFormEntries.length === 0"
					text="No quick entries yet."
				/>
				<div v-else class="flex flex-col gap-3">
					<FadeTransition
						v-for="(entry, index) in record.quickFormEntries"
						:key="entry.id"
						:index="index"
					>
						<div class="panel flex flex-col gap-8">
							<div class="row-between gap-2">
								<p class="eyebrow">
									{{ entry.formConfiguration.name }} · {{ entry.time }}
								</p>
								<Button
									v-if="canEditQuick(entry)"
									variant="outline"
									size="sm"
									:aria-label="`Edit ${entry.formConfiguration.name} from ${entry.time}`"
									@click="editQuickEntry(entry)"
								>
									<Pencil class="size-4" />
									Edit
								</Button>
							</div>
							<EntryFieldRow
								v-for="submission in entry.submissions"
								:key="submission.id"
								:form-configuration="entry.formConfiguration"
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
			<div v-if="loading" class="fixed inset-x-0 inset-y-0 z-50 flex items-center justify-center md:pl-(--sidebar-width)">
				<Spinner class="size-6" />
			</div>
		</template>

		<AlertDialog :open="deleteOpen" @update:open="closeDelete">
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle
						>Delete the day for {{ record?.date }}?</AlertDialogTitle
					>
					<AlertDialogDescription>
						This deletes the day and all of its entries. You cannot undo
						this.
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
