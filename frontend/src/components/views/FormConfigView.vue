<script lang="ts">
import { defineComponent } from "vue";
import { toast } from "vue-sonner";
import { ChevronDown, Plus, Trash2 } from "@lucide/vue";
import { errorMessage } from "@/lib/errors";
import * as repository from "@/lib/repository";
import FormConfigEditor from "../config/FormConfigEditor.vue";
import FormIconPicker from "@/components/config/FormIconPicker.vue";
import SegmentedToggle from "@/components/forms/SegmentedToggle.vue";
import JournalCardGrid from "../journals/JournalCardGrid.vue";
import PageHeader from "@/components/PageHeader.vue";
import LoadingState from "@/components/LoadingState.vue";
import ErrorState from "@/components/ErrorState.vue";
import PageTransition from "@/components/PageTransition.vue";
import FadeTransition from "@/components/FadeTransition.vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { DEFAULT_FORM_ICON } from "@/lib/formIcons";
import { FORM_PRESETS, getFormPreset } from "@/lib/formPresets";
import type {
	FormConfiguration,
	JournalConfiguration,
	JournalListItem,
} from "@shared/types";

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

// The config page pulls into the layout's side gutter below md, where the
// nav dock means the whole width is available and the default 1.5rem gutter
// wastes it; md restores the centred page. The classes live here because a
// comment above the tag in the template would give the view a fragment root,
// and the router's transition cannot animate a view that has no single root
// element: leaving the screen would blank the app.
const CONFIG_PAGE_CLASS = "page page--wide -mx-3 md:mx-auto";

export default defineComponent({
	name: "FormConfigView",
	components: {
		FormConfigEditor,
		FormIconPicker,
		SegmentedToggle,
		JournalCardGrid,
		PageHeader,
		LoadingState,
		ErrorState,
		PageTransition,
		FadeTransition,
		Button,
		Input,
		Label,
		Select,
		SelectContent,
		SelectItem,
		SelectTrigger,
		SelectValue,
		Plus,
		Trash2,
		ChevronDown,
		DropdownMenu,
		DropdownMenuContent,
		DropdownMenuItem,
		DropdownMenuLabel,
		DropdownMenuSeparator,
		DropdownMenuTrigger,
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
			// Drafts for every form of each kind stay loaded while the dialog is
			// open, so switching the form or the kind never loses edits.
			dailyForms: [] as FormConfiguration[],
			quickForms: [] as FormConfiguration[],
			// The serialized forms the server holds, so the footer can tell
			// whether the draft would change anything (a reorder included).
			dailySaved: [] as FormConfiguration[],
			quickSaved: [] as FormConfiguration[],
			selectedFormId: null as string | null,
			// The dialog's second tab set: the form's name and icon (details)
			// or the groups and fields that build it (fields).
			formSection: "details" as "details" | "fields",
			formSections: [
				{ value: "details", label: "Details" },
				{ value: "fields", label: "Fields" },
			] as { value: "details" | "fields"; label: string }[],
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
		activeForms(): FormConfiguration[] {
			if (this.editingForm === "daily") return this.dailyForms;
			if (this.editingForm === "quick") return this.quickForms;
			return [];
		},
		activeSavedForms(): FormConfiguration[] {
			if (this.editingForm === "daily") return this.dailySaved;
			if (this.editingForm === "quick") return this.quickSaved;
			return [];
		},
		activeForm(): FormConfiguration | null {
			return (
				this.activeForms.find((form) => form.id === this.selectedFormId) ??
				null
			);
		},
		// The serialized drafts are exactly what Save writes, so comparing the
		// kind's whole list with the last saved copy is what tells the footer
		// whether anything changed. Comparing the list (not just the selected
		// form) is what makes an added or deleted form dirty too.
		formDirty(): boolean {
			const current = this.activeForms;
			const saved = this.activeSavedForms;
			if (current.length !== saved.length) return true;
			return current.some((form, index) => {
				const savedForm = saved[index];
				return (
					savedForm === undefined ||
					formConfigurationsDiffer(
						serializeForm(form, this.optionTexts),
						savedForm,
					)
				);
			});
		},
		configDialogClass() {
			return CONFIG_DIALOG_CLASS;
		},
		configEditorClass() {
			return CONFIG_EDITOR_CLASS;
		},
		configPageClass() {
			return CONFIG_PAGE_CLASS;
		},
		// Each form kind offers its own preset list: daily presets are
		// reflective layouts, quick presets are short captures.
		formPresets() {
			if (!this.editingForm) return FORM_PRESETS;
			return FORM_PRESETS.filter((preset) => preset.kind === this.editingForm);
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
		// Opens the config dialog on the journal card's daily form; the form
		// selector inside then reaches every other form.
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
		// Switches the dialog between the journal's daily and quick forms
		// without closing it. Both drafts stay loaded, and clearing the error
		// leaves a load or save failure behind for the editor rather than
		// replacing it for good.
		selectForm(which: "daily" | "quick") {
			if (this.saving) return;
			this.editingForm = which;
			this.selectedFormId = this.activeForms[0]?.id ?? null;
			this.error = null;
		},
		// The toggle emits a plain string; only the two form kinds are valid.
		selectFormValue(value: string) {
			if (value === "daily" || value === "quick") this.selectForm(value);
		},
		selectFormById(value: unknown) {
			if (typeof value === "string") this.selectedFormId = value;
		},
		// The toggle emits a plain string; only the two sections are valid.
		selectSection(value: string) {
			if (value === "details" || value === "fields") this.formSection = value;
		},
		pickFormIcon(key: string) {
			if (this.activeForm) this.activeForm.icon = key;
		},
		// A new form starts blank with one empty group and stays unsaved until
		// Save writes it into the journal.
		addBlankForm() {
			if (!this.editingForm) return;
			const form: FormConfiguration = {
				id: crypto.randomUUID(),
				name: this.uniqueFormName("New form"),
				icon: DEFAULT_FORM_ICON,
				groups: [{ id: crypto.randomUUID(), name: "", fields: [] }],
			};
			this.activeForms.push(form);
			this.selectedFormId = form.id;
		},
		// Adds a baked-in preset layout to the kind being edited. The preset
		// build already carries fresh ids; only the name is de-duplicated
		// with a numeric suffix so adding the same preset twice stays valid.
		addPresetForm(key: string) {
			if (!this.editingForm) return;
			const preset = getFormPreset(key);
			if (!preset) return;
			const form = preset.build();
			form.name = this.uniqueFormName(form.name);
			this.activeForms.push(form);
			hydrateOptions(form, this.optionTexts);
			this.selectedFormId = form.id;
		},
		// Suffix numbers keep preset and blank names unique within the kind
		// being edited ("Gratitude Practice", "Gratitude Practice 2", …).
		uniqueFormName(base: string): string {
			const taken = new Set(
				this.activeForms.map((form) => form.name.trim().toLowerCase()),
			);
			const clean = base.trim() || "New form";
			if (!taken.has(clean.toLowerCase())) return clean;
			let counter = 2;
			while (taken.has(`${clean} ${counter}`.toLowerCase())) counter += 1;
			return `${clean} ${counter}`;
		},
		// Removing a form never touches entries: each entry keeps the snapshot
		// it was submitted with. The last form of a kind cannot be deleted so
		// the entries screen always has something to open.
		deleteForm() {
			const form = this.activeForm;
			if (!form || this.activeForms.length <= 1) return;
			const index = this.activeForms.findIndex(
				(candidate) => candidate.id === form.id,
			);
			if (index !== -1) this.activeForms.splice(index, 1);
			this.selectedFormId = this.activeForms[0]?.id ?? null;
		},
		// Clears the per-journal editor state so the editor and the error
		// banner start fresh for the next opened config.
		resetEditor() {
			this.error = null;
			this.journal = null;
			this.dailyForms = [];
			this.quickForms = [];
			this.dailySaved = [];
			this.quickSaved = [];
			this.selectedFormId = null;
			this.optionTexts = {};
			this.formSection = "details";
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
				this.dailyForms = config.dailyForms;
				this.quickForms = config.quickForms;
				this.optionTexts = {};
				for (const form of [...config.dailyForms, ...config.quickForms]) {
					// Backfill the picker's default so the editor shows the
					// effective icon for configs written before icons existed.
					// The saved baseline serializes the same default, so this
					// alone never marks the form dirty.
					form.icon ??= DEFAULT_FORM_ICON;
					hydrateOptions(form, this.optionTexts);
				}
				// The saved baseline is the serialized form, matching what Save
				// writes back.
				this.dailySaved = config.dailyForms.map((form) =>
					snapshotFormConfiguration(serializeForm(form, this.optionTexts)),
				);
				this.quickSaved = config.quickForms.map((form) =>
					snapshotFormConfiguration(serializeForm(form, this.optionTexts)),
				);
				this.selectedFormId = this.activeForms[0]?.id ?? null;
			} catch (error) {
				this.error = errorMessage(error);
			} finally {
				this.loadingConfig = false;
			}
		},
		async saveForm(which: "daily" | "quick") {
			if (!this.journal) return;
			if (!this.activeForm) return;
			// Every form of the kind is written together, so every draft is
			// validated before anything is persisted. The offending form is
			// selected so the error points at what needs fixing.
			const drafts = which === "daily" ? this.dailyForms : this.quickForms;
			for (const draft of drafts) {
				const validationError = validateForm(draft);
				if (validationError) {
					this.selectedFormId = draft.id;
					toast.error(validationError);
					return;
				}
			}
			this.saving = which;
			this.error = null;
			try {
				// Serialize the whole kind, so a save never persists another form's
				// half-edited option drafts or untrimmed names.
				const forms = drafts.map((draft) =>
					serializeForm(draft, this.optionTexts),
				);
				const updated: JournalConfiguration =
					which === "daily"
						? { ...this.journal, dailyForms: forms }
						: { ...this.journal, quickForms: forms };
				await repository.storeJournalConfig({
					journalId: this.journal.id,
					config: updated,
				});
				this.journal = updated;
				// The whole saved list is the new baseline, matching what was
				// written. Reflect the normalized (trimmed) state in the editor and
				// its option drafts.
				const savedForms = forms.map((saved) =>
					snapshotFormConfiguration(saved),
				);
				if (which === "daily") {
					this.dailyForms = forms;
					this.dailySaved = savedForms;
				} else {
					this.quickForms = forms;
					this.quickSaved = savedForms;
				}
				for (const saved of forms) hydrateOptions(saved, this.optionTexts);
				// The list holds only what a journal card renders, so a renamed
				// journal is reflected there by id and name alone.
				const journalIndex = this.journals.findIndex(
					(journal) => journal.id === updated.id,
				);
				if (journalIndex !== -1) {
					this.journals[journalIndex] = {
						id: updated.id,
						name: updated.name,
					};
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
	<PageTransition :class="configPageClass">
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
			@configure="editForm($event, 'daily')"
		/>

		<Dialog :open="configOpen" @update:open="closeConfig">
			<DialogContent :class="configDialogClass">
				<DialogHeader>
					<DialogTitle>Configure forms</DialogTitle>
					<DialogDescription v-if="journal">
						Building the daily and quick forms for "{{ journal.name }}".
					</DialogDescription>
				</DialogHeader>

				<!-- Editing both kinds from one dialog saves closing it and
				     picking the other form off the journal card. -->
				<div v-if="journal && editingForm" class="space-y-2">
					<SegmentedToggle
						:model-value="editingForm"
						:options="formOptions"
						variant="filled"
						:disabled="saving !== ''"
						@update:model-value="selectFormValue"
					/>
					<div class="flex items-center gap-2">
						<Select
							:model-value="selectedFormId ?? undefined"
							@update:model-value="selectFormById"
						>
							<SelectTrigger class="min-w-0 flex-1" aria-label="Form">
								<SelectValue placeholder="Select form" />
							</SelectTrigger>
							<SelectContent>
								<SelectItem
									v-for="form in activeForms"
									:key="form.id"
									:value="form.id"
								>
									{{ form.name }}
								</SelectItem>
							</SelectContent>
						</Select>
						<DropdownMenu>
							<DropdownMenuTrigger as-child>
								<Button
									type="button"
									variant="outline"
									:disabled="saving !== ''"
									aria-label="Add form"
								>
									<Plus />
									New form
									<ChevronDown />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end" class="min-w-56">
								<DropdownMenuItem @click="addBlankForm">
									Blank form
								</DropdownMenuItem>
								<DropdownMenuSeparator />
								<DropdownMenuLabel>Start from preset</DropdownMenuLabel>
								<DropdownMenuItem
									v-for="preset in formPresets"
									:key="preset.key"
									:title="preset.description"
									@click="addPresetForm(preset.key)"
								>
									{{ preset.name }}
								</DropdownMenuItem>
							</DropdownMenuContent>
						</DropdownMenu>
						<Button
							type="button"
							variant="outline"
							size="icon"
							aria-label="Delete form"
							:disabled="saving !== '' || activeForms.length <= 1"
							@click="deleteForm"
						>
							<Trash2 />
						</Button>
					</div>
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

				<template v-else-if="journal && activeForm">
					<SegmentedToggle
						:model-value="formSection"
						:options="formSections"
						:disabled="saving !== ''"
						@update:model-value="selectSection"
					/>
					<FadeTransition :key="formSection" :class="configEditorClass">
						<div v-if="formSection === 'details'" class="flex flex-col gap-4">
							<div class="flex flex-col gap-1.5">
								<Label for="form-name">Form name</Label>
								<Input id="form-name" v-model="activeForm.name" maxlength="60" />
							</div>
							<div class="flex flex-col gap-1.5">
								<Label>Form icon</Label>
								<FormIconPicker
									:model-value="activeForm.icon"
									@update:model-value="pickFormIcon"
								/>
							</div>
						</div>
						<FormConfigEditor
							v-else
							:key="activeForm.id"
							:form="activeForm"
							:option-texts="optionTexts"
						/>
					</FadeTransition>
				</template>

				<DialogFooter
					v-if="journal && activeForm"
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
