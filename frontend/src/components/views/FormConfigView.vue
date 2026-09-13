<script lang="ts">
import { defineComponent } from "vue";
import { toast } from "vue-sonner";
import * as repository from "@/lib/repository";
import FormConfigEditor from "../config/FormConfigEditor.vue";
import { Label } from "@/components/ui/label";
import {
	hydrateOptions,
	serializeForm,
	validateForm,
} from "@/lib/formConfig";
import type {
	FormConfiguration,
	JournalConfiguration,
} from "../../../../shared/types";

export default defineComponent({
	name: "FormConfigView",
	components: { FormConfigEditor, Label },
	data() {
		return {
			journals: [] as JournalConfiguration[],
			journal: null as JournalConfiguration | null,
			selectedJournalId: "",
			dailyForm: null as FormConfiguration | null,
			quickForm: null as FormConfiguration | null,
			// Multiselect field options are typed as a comma/newline separated
			// string while editing and parsed into options when saving.
			optionTexts: {} as Record<string, string>,
			loadingJournals: false,
			loadingConfig: false,
			saving: "" as "" | "daily" | "quick",
			error: null as string | null,
		};
	},
	mounted() {
		this.loadJournals();
	},
	methods: {
		async loadJournals() {
			this.loadingJournals = true;
			try {
				this.journals = await repository.listJournals();
			} catch (error) {
				const message =
					error instanceof Error ? error.message : String(error);
				toast.error(`Could not load journals: ${message}`);
			} finally {
				this.loadingJournals = false;
			}
		},
		selectJournal() {
			this.error = null;
			this.journal = null;
			this.dailyForm = null;
			this.quickForm = null;
			this.optionTexts = {};
			if (!this.selectedJournalId) return;
			void this.loadConfig(this.selectedJournalId);
		},
		async loadConfig(journalId: string) {
			this.loadingConfig = true;
			try {
				const config = await repository.getJournalConfig({ journalId });
				this.journal = config;
				this.dailyForm = config.dailyFormConfiguration;
				this.quickForm = config.quickFormConfiguration;
				this.optionTexts = {};
				hydrateOptions(config.dailyFormConfiguration, this.optionTexts);
				hydrateOptions(config.quickFormConfiguration, this.optionTexts);
			} catch (error) {
				this.error =
					error instanceof Error ? error.message : String(error);
			} finally {
				this.loadingConfig = false;
			}
		},
		async saveForm(which: "daily" | "quick") {
			if (!this.journal) return;
			const form = which === "daily" ? this.dailyForm : this.quickForm;
			if (!form) return;
			const validationError = validateForm(form);
			if (validationError) {
				toast.error(validationError);
				return;
			}
			this.saving = which;
			this.error = null;
			try {
				const serialized = serializeForm(form, this.optionTexts);
				const key =
					which === "daily"
						? "dailyFormConfiguration"
						: "quickFormConfiguration";
				const updated: JournalConfiguration = {
					...this.journal,
					[key]: serialized,
				};
				await repository.storeJournalConfig({
					journalId: this.journal.id,
					config: updated,
				});
				this.journal = updated;
				// Reflect the normalized (trimmed) state in the editor and its
				// option drafts.
				if (which === "daily") {
					this.dailyForm = serialized;
				} else {
					this.quickForm = serialized;
				}
				hydrateOptions(serialized, this.optionTexts);
				const index = this.journals.findIndex(
					(j) => j.id === updated.id,
				);
				if (index !== -1) this.journals[index] = updated;
				toast.success(
					`${which === "daily" ? "Daily" : "Quick"} form saved.`,
				);
			} catch (error) {
				this.error =
					error instanceof Error ? error.message : String(error);
				toast.error(this.error ?? "Could not save the form.");
			} finally {
				this.saving = "";
			}
		},
	},
});
</script>

<template>
	<section class="page page--wide">
		<header>
			<h1 class="page-title">Form configuration</h1>
			<p class="page-lead">
				Choose a journal, then add groups and fields to build its daily
				and quick forms.
			</p>
		</header>

		<div class="flex flex-col gap-2">
			<Label for="journal-select">
				Journal
			</Label>
			<select
				id="journal-select"
				v-model="selectedJournalId"
				:disabled="loadingJournals"
				@change="selectJournal"
				class="input max-w-sm"
			>
				<option value="" disabled>Select a journal…</option>
				<option
					v-for="journal in journals"
					:key="journal.id"
					:value="journal.id"
				>
					{{ journal.name }}
				</option>
			</select>
		</div>

		<p v-if="loadingConfig" class="muted">
			Loading configuration…
		</p>

		<div v-else-if="error" class="panel--error">
			<p class="text-sm text-rose-300">{{ error }}</p>
		</div>

		<div
			v-else-if="journal && dailyForm && quickForm"
			class="flex flex-col gap-8"
		>
			<FormConfigEditor
				title="Daily form"
				description="Shown once per day."
				:form="dailyForm"
				:option-texts="optionTexts"
				:saving="saving === 'daily'"
				@save="saveForm('daily')"
			/>
			<FormConfigEditor
				title="Quick form"
				description="Blank each time it opens."
				:form="quickForm"
				:option-texts="optionTexts"
				:saving="saving === 'quick'"
				@save="saveForm('quick')"
			/>
		</div>
	</section>
</template>