<script lang="ts">
import { defineComponent } from "vue";
import { toast } from "vue-sonner";
import { errorMessage } from "@/lib/errors";
import * as repository from "@/lib/repository";
import { getLastJournalId } from "@/lib/lastJournal";
import { createDefaultJournal } from "@shared/defaults";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import JournalCardGrid from "../journals/JournalCardGrid.vue";
import PageHeader from "@/components/PageHeader.vue";
import type { JournalListItem } from "@shared/types";

export default defineComponent({
	name: "JournalListView",
	components: { Button, Input, Label, JournalCardGrid, PageHeader },
	data() {
		return {
			journalName: "",
			creating: false,
			deletingId: null as string | null,
			loadingJournals: false,
			journals: [] as JournalListItem[],
		};
	},
	computed: {
		journalCountLead(): string {
			return `${this.journals.length} ${
				this.journals.length === 1 ? "journal" : "journals"
			} created`;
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
			} catch (error) {
				const message = errorMessage(error);
				toast.error(`Could not load journals: ${message}`);
			} finally {
				this.loadingJournals = false;
			}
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
				this.journalName = "";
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
		<PageHeader title="Journals" :lead="journalCountLead" />

		<form @submit.prevent="createJournal" class="panel">
			<Label for="journal-name" class="mb-2 block"> New journal </Label>
			<div class="flex gap-3">
				<Input
					id="journal-name"
					v-model="journalName"
					type="text"
					placeholder="Journal name"
					autocomplete="off"
					:disabled="creating"
					class="flex-1"
				/>
				<Button type="submit" :disabled="creating">
					{{ creating ? "Creating…" : "Create journal" }}
				</Button>
			</div>
		</form>

		<JournalCardGrid
			:journals="journals"
			:loading="loadingJournals"
			:deleting-id="deletingId"
			@select="openJournal"
			@delete="deleteJournal"
		/>
	</section>
</template>
