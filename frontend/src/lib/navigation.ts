import type { Component } from "vue";
import { NotebookPen, ChartColumn, Form, Settings } from "@lucide/vue";

// The same 4 sections rendered by both the sidebar and the dock layout, so the
// two surfaces stay in lockstep. Words and icons follow the nav dock's labels.
export interface NavItem {
	title: string;
	routeName: string;
	// Every route name that belongs to this section. A section can span several
	// routes — the Journal one covers the journal list plus the journal, entry
	// detail, and entry form screens it opens.
	activeRouteNames: string[];
	icon: Component;
}

export const NAV_ITEMS: NavItem[] = [
	{
		title: "Journal",
		routeName: "entries",
		activeRouteNames: [
			"entries",
			"journalEntries",
			"journalEntryDetail",
			"journalForm",
		],
		icon: NotebookPen,
	},
	{
		title: "Data",
		routeName: "data",
		activeRouteNames: ["data"],
		icon: ChartColumn,
	},
	{
		title: "Configure",
		routeName: "config",
		activeRouteNames: ["config", "formConfig", "formEditor"],
		icon: Form,
	},
	{
		title: "Settings",
		routeName: "settings",
		activeRouteNames: ["settings"],
		icon: Settings,
	},
];

// vue-router matches a link against the current route's records, and these
// routes are all flat siblings rather than nested children, so a link to
// `entries` is inactive on `journalEntries`. Both nav surfaces highlight from
// this check instead, so a section stays lit while the user is anywhere inside
// it.
export function isNavItemActive(item: NavItem, routeName: unknown): boolean {
	return (
		typeof routeName === "string" && item.activeRouteNames.includes(routeName)
	);
}
