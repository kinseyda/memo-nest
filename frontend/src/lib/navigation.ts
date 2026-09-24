import type { Component } from "vue";
import { NotebookPen, ChartColumn, Form, Settings } from "@lucide/vue";

// The same 4 routes rendered by both the sidebar and the dock layout, so the
// two surfaces stay in lockstep. Words and icons follow the nav dock's labels.
export interface NavItem {
	title: string;
	routeName: string;
	icon: Component;
}

export const NAV_ITEMS: NavItem[] = [
	{ title: "Journal", routeName: "entries", icon: NotebookPen },
	{ title: "Stats", routeName: "reports", icon: ChartColumn },
	{ title: "Configure", routeName: "config", icon: Form },
	{ title: "Settings", routeName: "account", icon: Settings },
];
