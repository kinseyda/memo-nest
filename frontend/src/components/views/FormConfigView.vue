<script lang="ts">
import { defineComponent } from "vue";
import { toast } from "vue-sonner";
import { errorMessage } from "@/lib/errors";
import * as repository from "@/lib/repository";
import FormConfigEditor from "../config/FormConfigEditor.vue";
import JournalCardGrid from "../journals/JournalCardGrid.vue";
import PageHeader from "@/components/PageHeader.vue";
import LoadingState from "@/components/LoadingState.vue";
import ErrorState from "@/components/ErrorState.vue";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { useLayoutStore } from "@/stores/layout";
import { hydrateOptions, serializeForm, validateForm } from "@/lib/formConfig";
import type { FormConfiguration, JournalConfiguration } from "@shared/types";

// The JournalConfiguration property each editor writes back to, keyed by the
// editor selection so a schema rename fails at compile time instead of
// silently building an unknown key.
const FORM_CONFIG_KEYS = {
	daily: "dailyFormConfiguration",
	quick: "quickFormConfiguration",
} as const satisfies Record<"daily" | "quick", keyof JournalConfiguration>;

export default defineComponent({
	name: "FormConfigView",
	components: {
		FormConfigEditor,
		JournalCardGrid,
		PageHeader,
		LoadingState,
		ErrorState,
		Dialog,
		DialogContent,
		DialogDescription,
		DialogHeader,
		DialogTitle,
	},
	data() {
		return {
			journals: [] as JournalConfiguration[],
			journal: null as JournalConfiguration | null,
			selectedJournalId: "",
			configOpen: false,
			dailyForm: null as FormConfiguration | null,
			quickForm: null as FormConfiguration | null,
			// Multiselect field options are typed as a comma/newline separated
			// string while editing and parsed into options when saving.
			optionTexts: {} as Record<string, string>,
			loadingJournals: false,
			loadingConfig: false,
			deletingId: null as string | null,
			saving: "" as "" | "daily" | "quick",
			error: null as string | null,
		};
	},
	computed: {
		// Portrait: cover the screen. Landscape: centered dialog.
		configDialogClass() {
			const layoutStore = useLayoutStore();
			return layoutStore.layout === "dock"
				? "m-0 flex h-dvh w-full max-w-none flex-col rounded-none border-0"
				: "flex flex-col";
		},
		// In portrait the dialog owns the screen, so its body scrolls instead of
		// the overlay.
		configEditorClass() {
			const layoutStore = useLayoutStore();
			return layoutStore.layout === "dock"
				? "flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto pb-8 pr-1"
				: "flex flex-col gap-8";
		},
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
				const message = errorMessage(error);
				toast.error(`Could not load journals: ${message}`);
			} finally {
				this.loadingJournals = false;
			}
		},
		selectJournal(journal: JournalConfiguration) {
			this.resetEditor();
			this.selectedJournalId = journal.id;
			this.configOpen = true;
			void this.loadConfig(journal.id);
		},
		// Resets the editor state when the sheet closes so the next selection
		// loads the config from scratch again.
		closeConfig(open: boolean) {
			if (open) return;
			this.configOpen = false;
			this.resetEditor();
		},
		// Clears the per-journal editor state so the editor and the error
		// banner start fresh for the next opened config.
		resetEditor() {
			this.error = null;
			this.journal = null;
			this.dailyForm = null;
			this.quickForm = null;
			this.optionTexts = {};
		},
		async deleteJournal(journal: JournalConfiguration) {
			this.deletingId = journal.id;
			try {
				this.journals = await repository.removeJournal(journal);
				if (this.selectedJournalId === journal.id) {
					this.selectedJournalId = "";
					this.configOpen = false;
					this.resetEditor();
				}
				toast.success(`Journal "${journal.name}" deleted.`);
			} catch (error) {
				const message = errorMessage(error);
				toast.error(message);
			} finally {
				this.deletingId = null;
			}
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
				this.error = errorMessage(error);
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
				const key = FORM_CONFIG_KEYS[which];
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
				const index = this.journals.findIndex((j) => j.id === updated.id);
				if (index !== -1) this.journals[index] = updated;
				toast.success(`${which === "daily" ? "Daily" : "Quick"} form saved.`);
			} catch (error) {
				this.error = errorMessage(error);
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
			<PageHeader
				title="Form configuration"
				lead="Choose a journal, then add groups and fields to build its daily and quick forms."
			/>
		</header>

		<JournalCardGrid
			:journals="journals"
			:loading="loadingJournals"
			:deleting-id="deletingId"
			@select="selectJournal"
			@delete="deleteJournal"
		/>

		<Dialog :open="configOpen" @update:open="closeConfig">
			<DialogContent :class="configDialogClass">
				<DialogHeader>
					<DialogTitle>Configure forms</DialogTitle>
					<DialogDescription v-if="journal">
						Building the daily and quick forms for "{{ journal.name }}".
					</DialogDescription>
				</DialogHeader>

				<LoadingState v-if="loadingConfig" text="Loading configuration…" />

				<ErrorState v-else-if="error" :error="error" />

				<div
					v-else-if="journal && dailyForm && quickForm"
					:class="configEditorClass"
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
			</DialogContent>
		</Dialog>
	</section>
</template>
