import type { FormConfiguration, JournalConfiguration } from "./types.js";

// Which of a journal's two form lists an entry belongs to.
export type FormEntryType = "daily" | "quick";

// The forms of one kind, in configuration order. The entries view uses this to
// decide between one-tap and the chooser, and the form view uses it to resolve
// a route that omits the form id.
export function formsFor(
	journal: JournalConfiguration,
	type: FormEntryType,
): FormConfiguration[] {
	return type === "daily" ? journal.dailyForms : journal.quickForms;
}

// The form a route or entry refers to, or null once it has been deleted. The
// null is what lets a form screen show its error state and a detail panel hide
// its edit action.
export function findJournalForm(
	journal: JournalConfiguration,
	type: FormEntryType,
	formId: string | undefined,
): FormConfiguration | null {
	if (formId === undefined || formId === "") return null;
	return formsFor(journal, type).find((form) => form.id === formId) ?? null;
}
