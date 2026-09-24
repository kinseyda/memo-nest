<script lang="ts">
import { defineComponent } from "vue";
import { z } from "zod";
import { toast } from "vue-sonner";
import { errorMessage } from "@/lib/errors";
import * as repository from "@/lib/repository";
import { createDefaultJournal } from "@shared/defaults";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import JournalCardGrid from "../journals/JournalCardGrid.vue";
import PageHeader from "@/components/PageHeader.vue";
import type { JournalConfiguration } from "@shared/types";

const journalNameSchema = z.string().trim().min(1, "Provide a journal name.");

export default defineComponent({
	name: "JournalListView",
	components: { Button, Input, Label, JournalCardGrid, PageHeader },
	data() {
		return {
			journalName: "",
			creating: false,
			deletingId: null as string | null,
			loadingJournals: false,
			journals: [] as JournalConfiguration[],
		};
	},
	computed: {
		journalCountLead(): string {
			return `${this.journals.length} ${
				this.journals.length === 1 ? "journal" : "journals"
			} created`;
		},
	},
	mounted() {
		// The repository read converges with the server first (a no-op on the
		// web thin client), so the grid reflects edits made elsewhere.
		void this.loadJournals();
	},
	methods: {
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
			const parsed = journalNameSchema.safeParse(this.journalName);
			if (!parsed.success) {
				toast.error(parsed.error.issues[0]?.message ?? "Invalid journal name.");
				return;
			}
			this.creating = true;
			try {
				const journalId = crypto.randomUUID();
				const config = {
					...createDefaultJournal(),
					id: journalId,
					name: parsed.data,
				};
				await repository.storeJournalConfig({ journalId, config });
				toast.success(`Journal "${parsed.data}" created.`);
				this.journalName = "";
				await this.loadJournals();
			} catch (error) {
				const message = errorMessage(error);
				toast.error(message);
			} finally {
				this.creating = false;
			}
		},
		openJournal(journal: JournalConfiguration) {
			this.$router.push({
				name: "journalEntries",
				params: { journalId: journal.id },
			});
		},
		async deleteJournal(journal: JournalConfiguration) {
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
