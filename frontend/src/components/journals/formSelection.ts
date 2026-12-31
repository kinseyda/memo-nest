import type { Component } from "vue";
import FormPickerRadial from "./FormPickerRadial.vue";
import FormPickerSheet from "./FormPickerSheet.vue";

// Registry of form selection mechanisms: the UI shown when a journal entry
// kind has more than one form to choose from. Each entry maps a stable id
// (persisted in the user's preferences) to the component that presents the
// choice; add new mechanisms here to surface them in the behaviour section of
// settings. Every mechanism component must honour the FormPickerSheet
// contract — props `open`, `entryType`, `forms`, `filledFormIds` and
// `dailyProgress`, emitting
// `update:open` and `select` — so the journal detail view can swap them
// without touching its logic.
// Today's fill state for one daily form: how many of its fields hold an answer
// and how many still do not.
export interface DailyFormProgress {
	filled: number;
	total: number;
}

export interface FormSelectionDefinition {
	id: string;
	label: string;
	component: Component;
}

export const FORM_SELECTION_PREF_KEY = "formSelectionMechanism";

export const FORM_SELECTION_MECHANISMS: FormSelectionDefinition[] = [
	{ id: "sheet", label: "Bottom sheet", component: FormPickerSheet },
	{ id: "radial", label: "Radial menu", component: FormPickerRadial },
];

export function resolveFormSelection(id: string): FormSelectionDefinition {
	return (
		FORM_SELECTION_MECHANISMS.find((mechanism) => mechanism.id === id) ??
		FORM_SELECTION_MECHANISMS[0]
	);
}
