<script lang="ts">
import { defineComponent } from "vue";
import { toast } from "vue-sonner";
import { errorMessage } from "@/lib/errors";
import * as repository from "@/lib/repository";
import FormConfigEditor from "../config/FormConfigEditor.vue";
import SegmentedToggle from "@/components/forms/SegmentedToggle.vue";
import JournalCardGrid from "../journals/JournalCardGrid.vue";
import PageHeader from "@/components/PageHeader.vue";
import LoadingState from "@/components/LoadingState.vue";
import ErrorState from "@/components/ErrorState.vue";
import PageTransition from "@/components/PageTransition.vue";
import FadeTransition from "@/components/FadeTransition.vue";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	formConfigurationsDiffer,
	hydrateOptions,
	serializeForm,
	snapshotFormConfiguration,
	validateForm,
} from "@/lib/formConfig";
import type {
	FormConfiguration,
	JournalConfiguration,
	JournalListItem,
} from "@shared/types";

// The JournalConfiguration property each editor writes back to, keyed by the
// editor selection so a schema rename fails at compile time instead of
// silently building an unknown key.
const FORM_CONFIG_KEYS = {
	daily: "dailyFormConfiguration",
	quick: "quickFormConfiguration",
} as const satisfies Record<"daily" | "quick", keyof JournalConfiguration>;

// The config dialog adapts to the layout with Tailwind's `md` breakpoint:
// below md (where the nav dock shows) the dialog owns the screen, at md it
// becomes a centered dialog that fills the viewport height less a one-rem
// gutter on each side. Holding that height keeps the footer in place and
// leaves the editor's slack below the last control, so short configs don't
// render as a small dialog that grows as groups are added.
const CONFIG_DIALOG_CLASS =
	"m-0 flex h-dvh w-full max-w-none flex-col rounded-none border-0 sm:max-w-none md:h-[calc(100dvh-2rem)] md:max-w-4xl md:overflow-hidden md:rounded-lg md:border";

// The dock layout's dialog owns the screen, so its body scrolls instead of the
// overlay; the sidebar dialog applies the same scrolling to the same body.
// Equal side padding keeps the scrollbar in its own lane at the far right,
// clear of the fields, with the same gutter on the left.
const CONFIG_EDITOR_CLASS =
	"flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 pb-8 md:pb-0";

export default defineComponent({
	name: "FormConfigView",
	components: {
		FormConfigEditor,
		SegmentedToggle,
		JournalCardGrid,
		PageHeader,
		LoadingState,
		ErrorState,
		PageTransition,
		FadeTransition,
		Button,
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle,
	},
	data() {
		return {
			journals: [] as JournalListItem[],
			journal: null as JournalConfiguration | null,
			configuringId: null as string | null,
			editingForm: "" as "" | "daily" | "quick",
			configOpen: false,
			dailyForm: null as FormConfiguration | null,
			quickForm: null as FormConfiguration | null,
			// The serialized form the server holds, so the footer can tell whether
			// the draft would change anything (a reorder included).
			dailySaved: null as FormConfiguration | null,
			quickSaved: null as FormConfiguration | null,
			formOptions: [
				{ value: "daily", label: "Daily" },
				{ value: "quick", label: "Quick" },
			] as { value: "daily" | "quick"; label: string }[],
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
		activeForm(): FormConfiguration | null {
			if (this.editingForm === "daily") return this.dailyForm;
			if (this.editingForm === "quick") return this.quickForm;
			return null;
		},
		activeSaved(): FormConfiguration | null {
			if (this.editingForm === "daily") return this.dailySaved;
			if (this.editingForm === "quick") return this.quickSaved;
			return null;
		},
		// The serialized draft is exactly what Save writes, so comparing it with
		// the last saved copy is what tells the footer whether anything changed.
		formDirty(): boolean {
			const form = this.activeForm;
			const saved = this.activeSaved;
			if (!form || !saved) return false;
			return formConfigurationsDiffer(
				serializeForm(form, this.optionTexts),
				saved,
			);
		},
		configDialogClass() {
			return CONFIG_DIALOG_CLASS;
		},
		configEditorClass() {
			return CONFIG_EDITOR_CLASS;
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
		// Opens the config dialog for a single form, chosen on the journal
		// card, so the daily and quick forms are edited one at a time.
		editForm(journal: JournalListItem, which: "daily" | "quick") {
			this.resetEditor();
			this.configuringId = journal.id;
			this.editingForm = which;
			this.configOpen = true;
			void this.loadConfig(journal.id);
		},
		// Resets the editor state when the dialog closes so the next selection
		// loads the config from scratch again.
		closeConfig(open: boolean) {
			if (open) return;
			this.configOpen = false;
			this.resetEditor();
		},
		// Switches the dialog between the journal's two forms without closing it.
		// Both drafts stay loaded, and clearing the error leaves a load or save
		// failure behind for the editor rather than replacing it for good.
		selectForm(which: "daily" | "quick") {
			if (this.saving) return;
			this.editingForm = which;
			this.error = null;
		},
		// The toggle emits a plain string; only the two form kinds are valid.
		selectFormValue(value: string) {
			if (value === "daily" || value === "quick") this.selectForm(value);
		},
		// Clears the per-journal editor state so the editor and the error
		// banner start fresh for the next opened config.
		resetEditor() {
			this.error = null;
			this.journal = null;
			this.dailyForm = null;
			this.quickForm = null;
			this.dailySaved = null;
			this.quickSaved = null;
			this.optionTexts = {};
			this.editingForm = "";
			this.configuringId = null;
		},
		async deleteJournal(journal: JournalListItem) {
			this.deletingId = journal.id;
			try {
				this.journals = await repository.removeJournal(journal);
				if (this.configuringId === journal.id) {
					this.configuringId = null;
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
				// The saved baseline is the serialized form, matching what Save
				// writes back.
				this.dailySaved = snapshotFormConfiguration(
					serializeForm(config.dailyFormConfiguration, this.optionTexts),
				);
				this.quickSaved = snapshotFormConfiguration(
					serializeForm(config.quickFormConfiguration, this.optionTexts),
				);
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
					this.dailySaved = snapshotFormConfiguration(serialized);
				} else {
					this.quickForm = serialized;
					this.quickSaved = snapshotFormConfiguration(serialized);
				}
				hydrateOptions(serialized, this.optionTexts);
				// The list holds only what a journal card renders, so a renamed
				// journal is reflected there by id and name alone.
				const index = this.journals.findIndex((j) => j.id === updated.id);
				if (index !== -1) {
					this.journals[index] = { id: updated.id, name: updated.name };
				}
				toast.success(`${which === "daily" ? "Daily" : "Quick"} form saved.`);
			} catch (error) {
				this.error = errorMessage(error);
				toast.error(this.error ?? "Could not save the form.");
			} finally {
				this.saving = "";
			}
		},
		// Saves the form the dialog is currently editing, wired to the footer
		// button shared by the daily and quick configs.
		saveCurrent() {
			if (!this.editingForm) return;
			void this.saveForm(this.editingForm);
		},
	},
});
</script>

<template>
	<!-- The negative margin pulls the page into the layout's side gutter below
	     md, where the nav dock means the whole width is available and the
	     default 1.5rem gutter wastes it; md restores the centred page. -->
	<PageTransition class="page page--wide -mx-3 md:mx-auto">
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
			:configuring-id="configuringId"
			:configurable="true"
			@delete="deleteJournal"
			@configure-daily="editForm($event, 'daily')"
		/>

		<Dialog :open="configOpen" @update:open="closeConfig">
			<DialogContent :class="configDialogClass">
				<DialogHeader>
					<DialogTitle>Configure {{ editingForm }} form</DialogTitle>
					<DialogDescription v-if="journal && editingForm">
						Building the {{ editingForm }} form for "{{ journal.name }}".
					</DialogDescription>
				</DialogHeader>

				<!-- Editing both forms from one dialog saves closing it and picking
				     the other form off the journal card. -->
				<div v-if="journal && editingForm" class="space-y-2">
					<SegmentedToggle
						:model-value="editingForm"
						:options="formOptions"
						variant="filled"
						:disabled="saving !== ''"
						@update:model-value="selectFormValue"
					/>
					<p v-if="formDirty" class="text-center text-xs text-muted-foreground">
						Unsaved changes
					</p>
				</div>

				<template v-if="loadingConfig">
					<FadeTransition>
						<LoadingState text="Loading configuration…" />
					</FadeTransition>
				</template>

				<template v-else-if="error">
					<FadeTransition>
						<ErrorState :error="error" />
					</FadeTransition>
				</template>

				<template v-else-if="journal && dailyForm && quickForm">
					<FadeTransition :class="configEditorClass">
						<FormConfigEditor
							v-if="editingForm === 'daily'"
							:form="dailyForm"
							:option-texts="optionTexts"
						/>
						<FormConfigEditor
							v-else
							:form="quickForm"
							:option-texts="optionTexts"
						/>
					</FadeTransition>
				</template>

				<DialogFooter
					v-if="journal && dailyForm && quickForm"
					class="border-t border-border pt-4"
				>
					<Button
						type="button"
						:disabled="saving !== '' || !formDirty"
						@click="saveCurrent"
					>
						{{ saving ? "Saving…" : "Save" }}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	</PageTransition>
</template>
