import type { Component } from "vue";
import JournalEntryList from "./JournalEntryList.vue";
import JournalEntryGrid from "./JournalEntryGrid.vue";
import JournalEntryCalendar from "./JournalEntryCalendar.vue";

// Registry of display modes for a journal's day records. Each entry maps a
// stable id (persisted in the user's preferences) to the component that
// renders the records; add new modes here to surface them in the header of the
// journal detail view.
export interface DisplayModeDefinition {
	id: string;
	label: string;
	component: Component;
}

export const DISPLAY_MODE_PREF_KEY = "journalDisplayMode";

export const DISPLAY_MODES: DisplayModeDefinition[] = [
	{ id: "list", label: "List", component: JournalEntryList },
	{ id: "grid", label: "Grid", component: JournalEntryGrid },
	{ id: "calendar", label: "Calendar", component: JournalEntryCalendar },
];

export function resolveDisplayMode(id: string): DisplayModeDefinition {
	return DISPLAY_MODES.find((mode) => mode.id === id) ?? DISPLAY_MODES[0];
}
