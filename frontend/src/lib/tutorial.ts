import { driver } from "driver.js";
import type { DriveStep, Driver, Popover } from "driver.js";
import "driver.js/dist/driver.css";
import "@/styles/tour.css";
import { getPref, removePref, setPref } from "./preferences";

// The tour is offered once per device. The key carries a version so a later
// rewrite of the tour can be shown again without touching older flags.
const TOUR_SEEN_PREF_KEY = "onboarding.tour.v1.seen";

export async function hasSeenTour(): Promise<boolean> {
	return getPref<boolean>(TOUR_SEEN_PREF_KEY, false);
}

export async function markTourSeen(): Promise<void> {
	await setPref(TOUR_SEEN_PREF_KEY, true);
}

export async function clearTourSeen(): Promise<void> {
	await removePref(TOUR_SEEN_PREF_KEY);
}

// Returns the first matching element that is actually on screen. Both nav
// surfaces stay mounted, so a selector can match the hidden one first.
function visibleElement(selector: string): Element | null {
	for (const element of document.querySelectorAll(selector)) {
		if (element.getClientRects().length > 0) return element;
	}
	return null;
}

interface TourSpot {
	selector: string | null;
	title: string;
	description: string;
}

// Steps anchored to the Journals screen. A spot whose anchor is missing is
// dropped, so the same list works on web and native (the sync pill exists only
// on native server accounts).
const TOUR_SPOTS: TourSpot[] = [
	{
		selector: null,
		title: "Welcome to MemoNest",
		description:
			"This short tour shows the main parts of the app and what you can change. Skip it at any time; you can replay it from Settings later.",
	},
	{
		selector: '[data-tour="add-journal"]',
		title: "Start with a journal",
		description:
			"Journals keep entries apart. Tap the plus button to create your first journal.",
	},
	{
		selector: '[data-tour="nav-entries"]',
		title: "Your journals",
		description:
			"Open a journal here to read its entries and add new ones.",
	},
	{
		selector: '[data-tour="nav-data"]',
		title: "Data",
		description:
			"Export your journal data as JSON. More data tools will arrive here later.",
	},
	{
		selector: '[data-tour="nav-config"]',
		title: "Configure",
		description:
			"Change how each journal works: daily and quick forms, their fields and groups, and how entries are displayed.",
	},
	{
		selector: '[data-tour="nav-settings"]',
		title: "Settings",
		description:
			"Pick a theme, control animations and reminders, and manage your account and server.",
	},
	{
		selector: '[data-tour="sync"]',
		title: "Sync status",
		description:
			"Shows whether this device can reach your MemoNest server. Tap it to retry a sync.",
	},
];

function buildSteps(): DriveStep[] {
	const steps: DriveStep[] = [];
	for (const spot of TOUR_SPOTS) {
		let element: Element | null = null;
		if (spot.selector !== null) {
			element = visibleElement(spot.selector);
			if (!element) continue;
		}
		const inDock = element?.closest(".nav-bar") != null;
		const isNavItem = spot.selector?.startsWith('[data-tour="nav-') ?? false;
		const isFab = spot.selector === '[data-tour="add-journal"]';
		const popover: Popover = {
			title: spot.title,
			description: spot.description,
			side: inDock || isFab ? "top" : isNavItem ? "right" : "bottom",
			align: inDock
				? "center"
				: isFab
					? "end"
					: isNavItem
						? "start"
						: "center",
		};
		steps.push({ element: element ?? undefined, popover });
	}
	return steps;
}

let activeDriver: Driver | null = null;

// Starts the tour, or does nothing if one is already running. The seen flag is
// written when the tour closes for any reason: done, skip, or Escape.
export function startTour(): boolean {
	if (activeDriver) return true;

	const tour = driver({
		steps: buildSteps(),
		showProgress: true,
		showButtons: ["next", "previous"],
		nextBtnText: "Next",
		prevBtnText: "Back",
		doneBtnText: "Done",
		allowClose: false,
		overlayClickBehavior: "none",
		animate: true,
		smoothScroll: true,
		popoverClass: "memonest-tour",
		onPopoverRender(popover, { driver: tourDriver }) {
			// The tour has no close X; an explicit Skip button sits in the footer
			// instead so leaving early is obvious and named.
			popover.closeButton.style.display = "none";
			popover.footer
				.querySelectorAll(".memonest-tour-skip")
				.forEach((node) => node.remove());
			const skip = document.createElement("button");
			skip.type = "button";
			skip.className = "memonest-tour-skip";
			skip.textContent = "Skip tour";
			skip.addEventListener("click", () => tourDriver.destroy());
			popover.footer.insertBefore(skip, popover.footerButtons);
		},
		onDestroyed() {
			activeDriver = null;
			void markTourSeen();
		},
	});

	activeDriver = tour;
	tour.drive();
	return true;
}
