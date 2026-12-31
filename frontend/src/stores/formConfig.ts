import { defineStore } from "pinia";
import { computed, onScopeDispose, ref } from "vue";
import { errorMessage } from "@/lib/errors";
import {
	journalChangesRevision,
	subscribeToJournalChanges,
} from "@/lib/journalChanges";
import { randomUUID } from "@shared/uuid";
import { DEFAULT_FORM_ICON } from "@/lib/formIcons";
import { getFormPreset } from "@/lib/formPresets";
import {
	formConfigurationsDiffer,
	serializeForm,
	snapshotFormConfiguration,
	validateForm,
} from "@/lib/formConfig";
import type { FormKind } from "@/lib/formConfig";
import * as repository from "@/lib/repository";
import {
	DEFAULT_DAILY_RESET_TIME,
	normalizeDailyResetTime,
} from "@shared/time";
import type {
	FieldGroup,
	FormConfiguration,
	FormFieldConfiguration,
	JournalConfiguration,
	JournalListItem,
} from "@shared/types";

export interface FieldContext {
	form: FormConfiguration;
	group: FieldGroup;
	field: FormFieldConfiguration;
}

export type SaveResult =
	| { ok: true }
	| { ok: false; formId?: string; message: string };

// The open journal's drafts and the saved baseline they are compared against.
// The overview and the editor are separate routes, so this store is what
// survives leaving one for the other: it is in memory only, and a reload
// discards drafts exactly as closing the old dialog did. Route parameters stay
// the only selection source; the store just answers lookups.
export const useFormConfigStore = defineStore("formConfig", () => {
	const journals = ref<JournalListItem[]>([]);
	const journal = ref<JournalConfiguration | null>(null);
	// Drafts, mutated in place by the outline and inspector.
	const dailyForms = ref<FormConfiguration[]>([]);
	const quickForms = ref<FormConfiguration[]>([]);
	// Snapshots of the serialized drafts at the last load or save.
	const dailySaved = ref<FormConfiguration[]>([]);
	const quickSaved = ref<FormConfiguration[]>([]);
	// The journal's daily reset time, edited on the overview and written with
	// the daily forms. The loaded journal config is the saved baseline, so an
	// edit shows in the unsaved bar until Save writes it.
	const dailyResetTime = ref(DEFAULT_DAILY_RESET_TIME);
	const dailyResetTimeDirty = computed(
		() =>
			dailyResetTime.value !==
			normalizeDailyResetTime(journal.value?.dailyResetTime),
	);
	const loadingJournals = ref(false);
	const loadingConfig = ref(false);
	const saving = ref<FormKind | null>(null);
	const loadError = ref<string | null>(null);

	// Tags every load so a response for a journal the user has already left is
	// dropped instead of overwriting newer drafts.
	let loadToken = 0;
	// The journal-change revision the cached list was read at. A different
	// revision means a write happened since, so the next load fetches again.
	let loadedJournalsRevision = -1;

	const unsubscribeJournalChanges = subscribeToJournalChanges((change) => {
		if (!change.deleted) return;
		journals.value = journals.value.filter(
			(entry) => entry.id !== change.journalId,
		);
		if (journal.value?.id === change.journalId) reset();
	});
	onScopeDispose(unsubscribeJournalChanges);

	function formsOf(kind: FormKind): FormConfiguration[] {
		return kind === "daily" ? dailyForms.value : quickForms.value;
	}

	function savedOf(kind: FormKind): FormConfiguration[] {
		return kind === "daily" ? dailySaved.value : quickSaved.value;
	}

	function formById(kind: FormKind, formId: string): FormConfiguration | null {
		return formsOf(kind).find((form) => form.id === formId) ?? null;
	}

	function fieldContext(
		kind: FormKind,
		formId: string,
		fieldId: string,
	): FieldContext | null {
		const form = formById(kind, formId);
		if (!form) return null;
		for (const group of form.groups) {
			const field = group.fields.find((candidate) => candidate.id === fieldId);
			if (field) return { form, group, field };
		}
		return null;
	}

	// A form is dirty when it has no saved counterpart, or when its serialized
	// draft no longer equals it. Comparing by id (not index) keeps a pure
	// reorder of unchanged forms from reading as an edit.
	function formIsDirty(kind: FormKind, form: FormConfiguration): boolean {
		const saved = savedOf(kind).find((candidate) => candidate.id === form.id);
		if (!saved) return true;
		return formConfigurationsDiffer(serializeForm(form), saved);
	}

	function dirty(kind: FormKind): boolean {
		if (kind === "daily" && dailyResetTimeDirty.value) return true;
		return formsOf(kind).some((form) => formIsDirty(kind, form));
	}

	function dirtyFormIds(kind: FormKind): string[] {
		return formsOf(kind)
			.filter((form) => formIsDirty(kind, form))
			.map((form) => form.id);
	}

	function isSaved(kind: FormKind, formId: string): boolean {
		return savedOf(kind).some((form) => form.id === formId);
	}

	// Suffix numbers keep preset and blank names unique within the kind being
	// edited ("Gratitude Practice", "Gratitude Practice 2", …).
	function uniqueFormName(kind: FormKind, base: string): string {
		const taken = new Set(
			formsOf(kind).map((form) => form.name.trim().toLowerCase()),
		);
		const clean = base.trim() || "New form";
		if (!taken.has(clean.toLowerCase())) return clean;
		let counter = 2;
		while (taken.has(`${clean} ${counter}`.toLowerCase())) counter += 1;
		return `${clean} ${counter}`;
	}

	function reset() {
		loadToken += 1;
		journal.value = null;
		dailyForms.value = [];
		quickForms.value = [];
		dailySaved.value = [];
		quickSaved.value = [];
		dailyResetTime.value = DEFAULT_DAILY_RESET_TIME;
		loadError.value = null;
		loadingConfig.value = false;
	}

	// A data reset erases every journal on the device, so the cached list names
	// journals that no longer exist. Dropping it and marking it unread forces
	// the next picker to read the store again.
	function clear() {
		reset();
		journals.value = [];
		loadedJournalsRevision = -1;
		loadingJournals.value = false;
	}

	async function loadJournals(): Promise<void> {
		if (loadingJournals.value) return;
		const revision = journalChangesRevision();
		if (loadedJournalsRevision === revision) return;
		loadingJournals.value = true;
		try {
			journals.value = await repository.listJournals();
			// Keep the list marked stale when a write landed during the read, so
			// the next load picks that change up instead of serving it as current.
			loadedJournalsRevision = revision;
			loadError.value = null;
		} catch (error) {
			loadError.value = errorMessage(error);
		} finally {
			loadingJournals.value = false;
		}
	}

	// Loading the journal already open is a no-op, which is what makes moving
	// between the overview and the editor free and keeps unsaved drafts alive.
	async function load(journalId: string): Promise<boolean> {
		if (journal.value?.id === journalId && loadError.value === null) {
			return true;
		}
		const token = ++loadToken;
		loadingConfig.value = true;
		loadError.value = null;
		if (journal.value?.id !== journalId) {
			journal.value = null;
			dailyForms.value = [];
			quickForms.value = [];
			dailySaved.value = [];
			quickSaved.value = [];
			dailyResetTime.value = DEFAULT_DAILY_RESET_TIME;
		}
		try {
			const config = await repository.getJournalConfig({ journalId });
			if (token !== loadToken) return true;
			const resetTime = normalizeDailyResetTime(config.dailyResetTime);
			const daily = config.dailyForms.map(snapshotFormConfiguration);
			const quick = config.quickForms.map(snapshotFormConfiguration);
			for (const form of [...daily, ...quick]) {
				// Backfill the picker's default so the editor shows the effective
				// icon for configs written before icons existed. The baseline
				// serializes the same default, so this alone never reads as dirt.
				form.icon ??= DEFAULT_FORM_ICON;
			}
			journal.value = config;
			dailyForms.value = daily;
			quickForms.value = quick;
			dailyResetTime.value = resetTime;
			dailySaved.value = daily.map((form) =>
				snapshotFormConfiguration(serializeForm(form)),
			);
			quickSaved.value = quick.map((form) =>
				snapshotFormConfiguration(serializeForm(form)),
			);
			return true;
		} catch (error) {
			if (token === loadToken) loadError.value = errorMessage(error);
			return false;
		} finally {
			if (token === loadToken) loadingConfig.value = false;
		}
	}

	async function save(kind: FormKind): Promise<SaveResult> {
		const target = journal.value;
		if (!target) return { ok: false, message: "No journal is open." };
		const drafts = formsOf(kind);
		// Every form of the kind is written together, so every draft is
		// validated before anything is persisted.
		for (const draft of drafts) {
			const problem = validateForm(draft);
			if (problem) return { ok: false, formId: draft.id, message: problem };
		}
		saving.value = kind;
		try {
			const forms = drafts.map(serializeForm);
			const resetTime = normalizeDailyResetTime(dailyResetTime.value);
			const updated: JournalConfiguration =
				kind === "daily"
					? { ...target, dailyForms: forms, dailyResetTime: resetTime }
					: { ...target, quickForms: forms };
			await repository.storeJournalConfig({
				journalId: target.id,
				config: updated,
			});
			journal.value = updated;
			const saved = forms.map(snapshotFormConfiguration);
			if (kind === "daily") {
				dailyForms.value = forms;
				dailySaved.value = saved;
				// Write the normalized value back so the draft matches the
				// baseline even when a hand-edited value fell back to midnight.
				dailyResetTime.value = resetTime;
			} else {
				quickForms.value = forms;
				quickSaved.value = saved;
			}
			// The list holds only what a journal card renders.
			const index = journals.value.findIndex((entry) => entry.id === updated.id);
			if (index !== -1) {
				journals.value[index] = { id: updated.id, name: updated.name };
			}
			return { ok: true };
		} catch (error) {
			return { ok: false, message: errorMessage(error) };
		} finally {
			saving.value = null;
		}
	}

	function setDailyResetTime(value: string): void {
		dailyResetTime.value = normalizeDailyResetTime(value);
	}

	function addBlankForm(kind: FormKind): string {
		const form: FormConfiguration = {
			id: randomUUID(),
			name: uniqueFormName(kind, "New form"),
			icon: DEFAULT_FORM_ICON,
			groups: [],
		};
		formsOf(kind).push(form);
		return form.id;
	}

	function addPresetForm(kind: FormKind, presetKey: string): string | null {
		const preset = getFormPreset(presetKey);
		if (!preset || preset.kind !== kind) return null;
		const form = preset.build();
		form.name = uniqueFormName(kind, form.name);
		formsOf(kind).push(form);
		return form.id;
	}

	// Removing a form never touches entries: each entry keeps the snapshot it
	// was submitted with. The last form of a kind stays so the entries screen
	// always has something to open.
	function deleteForm(kind: FormKind, formId: string): boolean {
		const forms = formsOf(kind);
		if (forms.length <= 1) return false;
		const index = forms.findIndex((form) => form.id === formId);
		if (index === -1) return false;
		forms.splice(index, 1);
		return true;
	}

	async function deleteJournal(journalId: string): Promise<void> {
		const target = journals.value.find((entry) => entry.id === journalId);
		if (!target) return;
		journals.value = await repository.removeJournal(target);
		loadedJournalsRevision = journalChangesRevision();
	}

	return {
		journals,
		journal,
		dailyForms,
		quickForms,
		dailySaved,
		quickSaved,
		loadingJournals,
		loadingConfig,
		saving,
		loadError,
		dailyResetTime,
		dailyResetTimeDirty,
		setDailyResetTime,
		formsOf,
		savedOf,
		formById,
		fieldContext,
		dirty,
		dirtyFormIds,
		isSaved,
		loadJournals,
		load,
		save,
		addBlankForm,
		addPresetForm,
		deleteForm,
		deleteJournal,
		reset,
		clear,
	};
});
