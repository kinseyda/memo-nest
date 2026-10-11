<script lang="ts">
import { defineComponent } from "vue";
import { toast } from "vue-sonner";
import { PlusIcon } from "@lucide/vue";
import { errorMessage } from "@/lib/errors";
import * as repository from "@/lib/repository";
import { getLastJournalId } from "@/lib/lastJournal";
import { isNative } from "@/lib/platform";
import { createDefaultJournal } from "@shared/defaults";
import { useSessionStore } from "@/stores/session";
import { useSyncStore } from "@/stores/sync";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import FormFieldGroup from "@/components/forms/FormFieldGroup.vue";
import JournalCardGrid from "../journals/JournalCardGrid.vue";
import PageHeader from "@/components/PageHeader.vue";
import type { JournalListItem } from "@shared/types";

export default defineComponent({
	name: "JournalListView",
	components: {
		Button,
		PlusIcon,
		Input,
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle,
		FormFieldGroup,
		JournalCardGrid,
		PageHeader,
	},
	data() {
		return {
			journalName: "",
			addOpen: false,
			creating: false,
			deletingId: null as string | null,
			loadingJournals: false,
			journals: [] as JournalListItem[],
			// Entry count per journal id, for the card subtitles. A journal
			// missing here (its read failed) simply renders without a count.
			entryCounts: {} as Record<string, number>,
			sessionStore: useSessionStore(),
			syncStore: useSyncStore(),
		};
	},
	computed: {
		journalCountLead(): string {
			return `${this.journals.length} ${
				this.journals.length === 1 ? "journal" : "journals"
			} created`;
		},
		// What an empty list means depends on where the journals live. A native
		// server account that has never synced shows an empty device store even
		// though the account has journals elsewhere; "No journals yet." would
		// quietly misread that as an empty account.
		journalsEmptyText(): string {
			const account = this.sessionStore.offlineAccount;
			if (
				isNative() &&
				account?.kind === "server" &&
				this.syncStore.lastSyncAt === null
			) {
				return "No journals on this device yet — they will appear once the app has synced online.";
			}
			return "No journals yet.";
		},
		// ?all=1 is an explicit request for the grid, which is how the in-journal
		// "Back to journals" actions reach it: without the marker the resume below
		// would bounce them straight back into the journal they just left.
		showAllJournals(): boolean {
			return this.$route.query.all === "1";
		},
	},
	mounted() {
		void this.openJournals();
	},
	methods: {
		// This list is where a cold start, a sign-in and the journal nav item all
		// land, so hand the user back to the journal they were last in.
		async openJournals() {
			// A read is a load from the first await, not just from the store
			// read: keeping the flag on from the start keeps the grid from
			// painting its empty state while the resume/repository reads are in
			// flight (on native those are bridge round-trips that would
			// otherwise flash "No journals yet." over a populated account).
			this.loadingJournals = true;
			// The remembered id is a local read, so it comes back immediately.
			const lastJournalId = await getLastJournalId();
			// ?all=1 is an explicit request for the grid, so there is nothing to
			// resume into and no reason to probe for a journal.
			if (!this.showAllJournals && lastJournalId) {
				// Resume by asking for that one journal rather than loading the
				// whole list and searching it: a missing journal is the only thing
				// the list was needed to rule out, and the destination view loads
				// the same config anyway, so this costs one read and replaces
				// the navigation instead of stacking the grid behind it.
				if (await this.resumeInto(lastJournalId)) return;
			}
			await this.loadJournals();
		},
		// Navigates into the remembered journal if it still exists. Returns false
		// when it does not, so the caller falls back to the grid.
		async resumeInto(journalId: string): Promise<boolean> {
			try {
				await repository.getJournalConfig({ journalId });
			} catch {
				return false;
			}
			// Replace, so backing out of the resumed journal skips the grid the
			// user never meant to stop on.
			await this.$router.replace({
				name: "journalEntries",
				params: { journalId },
			});
			return true;
		},
		async loadJournals() {
			this.loadingJournals = true;
			try {
				this.journals = await repository.listJournals();
				await this.loadEntryCounts(this.journals);
			} catch (error) {
				const message = errorMessage(error);
				toast.error(`Could not load journals: ${message}`);
			} finally {
				this.loadingJournals = false;
			}
		},
		// Reads each journal's day records to count its entries for the card
		// subtitles. The reads run together so httpBatchLink coalesces them into
		// one round trip, and a failed read leaves just that card's count blank
		// rather than failing the whole list.
		async loadEntryCounts(journals: JournalListItem[]) {
			const counts: Record<string, number> = {};
			await Promise.all(
				journals.map(async (journal) => {
					try {
						const entries = await repository.listDayRecords({
							journalId: journal.id,
						});
						counts[journal.id] = entries.length;
					} catch {
						// Leave the journal uncounted.
					}
				}),
			);
			this.entryCounts = counts;
		},
		async createJournal() {
			// Validated inline rather than with a Zod schema: this one rule would
			// otherwise pull the whole Zod runtime into the startup bundle for
			// every user, including those who never create a journal.
			const name = this.journalName.trim();
			if (name.length === 0) {
				toast.error("Provide a journal name.");
				return;
			}
			this.creating = true;
			try {
				const journalId = crypto.randomUUID();
				const config = {
					...createDefaultJournal(),
					id: journalId,
					name,
				};
				await repository.storeJournalConfig({ journalId, config });
				toast.success(`Journal "${name}" created.`);
				// Only close once the journal exists, so a failed create leaves
				// the dialog open with the typed name for a retry.
				this.journalName = "";
				this.addOpen = false;
				await this.loadJournals();
			} catch (error) {
				const message = errorMessage(error);
				toast.error(message);
			} finally {
				this.creating = false;
			}
		},
		openJournal(journal: JournalListItem) {
			this.$router.push({
				name: "journalEntries",
				params: { journalId: journal.id },
			});
		},
		async deleteJournal(journal: JournalListItem) {
			this.deletingId = journal.id;
			try {
				this.journals = await repository.removeJournal(journal);
				const counts = { ...this.entryCounts };
				delete counts[journal.id];
				this.entryCounts = counts;
				toast.success(`Journal "${journal.name}" deleted.`);
			} catch (error) {
				const message = errorMessage(error);
				toast.error(message);
			} finally {
				this.deletingId = null;
			}
		},
	},
});
</script>

<template>
	<section class="page">
		<div class="flex flex-wrap items-start gap-3">
			<PageHeader title="Journals" :lead="journalCountLead" />

			<Button class="ml-auto" @click="addOpen = true">
				<PlusIcon />Add journal
			</Button>
		</div>

		<JournalCardGrid
			:journals="journals"
			:loading="loadingJournals"
			:deleting-id="deletingId"
			:empty-text="journalsEmptyText"
			:entry-counts="entryCounts"
			@select="openJournal"
			@delete="deleteJournal"
		/>

		<Dialog :open="addOpen" @update:open="addOpen = $event">
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Add journal</DialogTitle>
					<DialogDescription>
						Give the journal a name to keep its entries apart.
					</DialogDescription>
				</DialogHeader>

				<form class="space-y-4" @submit.prevent="createJournal">
					<FormFieldGroup label="Journal name" for="journal-name">
						<template #default="{ inputId }">
							<Input
								:id="inputId"
								v-model="journalName"
								type="text"
								placeholder="Journal name"
								autocomplete="off"
								:disabled="creating"
							/>
						</template>
					</FormFieldGroup>

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							:disabled="creating"
							@click="addOpen = false"
						>
							Cancel
						</Button>
						<Button type="submit" :disabled="creating">
							{{ creating ? "Creating…" : "Create journal" }}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	</section>
</template>
