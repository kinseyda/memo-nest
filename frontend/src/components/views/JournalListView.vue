<script lang="ts">
import { defineComponent } from "vue";
import { z } from "zod";
import { toast } from "vue-sonner";
import { trpc } from "@/lib/trpc";
import { createDefaultJournal } from "../../../../shared/defaults";
import { Button } from "@/components/ui/button";
import JournalList from "../journals/JournalList.vue";
import type { JournalConfiguration } from "../../../../shared/types";

const journalNameSchema = z.string().trim().min(1, "Provide a journal name.");

export default defineComponent({
	name: "JournalListView",
	components: { Button, JournalList },
	data() {
		return {
			journalName: "",
			creating: false,
			deletingId: null as string | null,
			loadingJournals: false,
			journals: [] as JournalConfiguration[],
		};
	},
	mounted() {
		this.loadJournals();
	},
	methods: {
		async loadJournals() {
			this.loadingJournals = true;
			try {
				this.journals = await trpc.listJournals.query();
			} catch (error) {
				const message =
					error instanceof Error ? error.message : String(error);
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
				await trpc.storeJournalConfig.mutate({ journalId, config });
				toast.success(`Journal "${parsed.data}" created.`);
				this.journalName = "";
				await this.loadJournals();
			} catch (error) {
				const message =
					error instanceof Error ? error.message : String(error);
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
				await trpc.deleteJournal.mutate({ journalId: journal.id });
				this.journals = this.journals.filter(
					(j) => j.id !== journal.id,
				);
				toast.success(`Journal "${journal.name}" deleted.`);
			} catch (error) {
				const message =
					error instanceof Error ? error.message : String(error);
				toast.error(message);
			} finally {
				this.deletingId = null;
			}
		},
	},
});
</script>

<template>
	<section class="mx-auto flex w-full max-w-3xl flex-col gap-6">
		<header>
			<h1 class="text-3xl font-bold text-slate-50">Journals</h1>
			<p class="mt-1 text-sm text-slate-400">
				{{ journals.length }} {{ journals.length === 1 ? "journal" : "journals" }} created
			</p>
		</header>

		<form @submit.prevent="createJournal"
			class="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
			<label for="journal-name" class="mb-2 block text-sm font-medium text-slate-200">
				New journal
			</label>
			<div class="flex gap-3">
				<input
					id="journal-name"
					v-model="journalName"
					type="text"
					placeholder="Journal name"
					autocomplete="off"
					:disabled="creating"
					class="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 disabled:opacity-60"
				/>
				<Button type="submit" :disabled="creating">
					{{ creating ? "Creating…" : "Create journal" }}
				</Button>
			</div>
		</form>

		<JournalList
			:journals="journals"
			:loading="loadingJournals"
			:deleting-id="deletingId"
			@select="openJournal"
			@delete="deleteJournal"
		/>
	</section>
</template>