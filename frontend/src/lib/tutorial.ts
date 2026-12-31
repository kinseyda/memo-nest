import { driver } from "driver.js";
import type { DriveStep, Driver, Popover } from "driver.js";
import "driver.js/dist/driver.css";
import "@/styles/tour.css";
import { getPref, removePref, setPref } from "./preferences";

// Each screen offers its tour once per device. The keys carry a version so a
// later rewrite of a tour can be shown again without touching older flags.
const TOUR_SCREEN_PREF_KEYS = {
	journals: "onboarding.tour.v2.seen",
	entries: "onboarding.tour.entries.seen",
	config: "onboarding.tour.config.v3.seen",
	formEditor: "onboarding.tour.formEditor.seen",
} as const;

export type TourScreen = keyof typeof TOUR_SCREEN_PREF_KEYS;

async function hasSeenScreenTour(screen: TourScreen): Promise<boolean> {
	return getPref<boolean>(TOUR_SCREEN_PREF_KEYS[screen], false);
}

async function markScreenTourSeen(screen: TourScreen): Promise<void> {
	await setPref(TOUR_SCREEN_PREF_KEYS[screen], true);
}

export async function clearTourSeen(): Promise<void> {
	await Promise.all(
		(Object.keys(TOUR_SCREEN_PREF_KEYS) as TourScreen[]).map((screen) =>
			removePref(TOUR_SCREEN_PREF_KEYS[screen]),
		),
	);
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
	// Overrides the placement the build logic picks from the anchor location.
	side?: "top" | "right" | "bottom" | "left";
	align?: "start" | "center" | "end";
}

interface ScreenTour {
	// The tour waits for this anchor before it starts, so steps that depend on
	// loaded data are not dropped when the view is still loading.
	readySelector: string;
	spots: TourSpot[];
}

// Steps anchored to the Journals screen. A spot whose anchor is missing is
// dropped, so the same list works on web and native (the sync pill exists only
// on native server accounts).
const JOURNALS_SPOTS: TourSpot[] = [
	{
		selector: null,
		title: "Welcome to MemoNest",
		description:
			"MemoNest is a journal for any text you want to keep organized on a daily basis.<br>It is designed to make it easy to create personal data forms and fill them out every day, resulting in organized, structured data about you.",
	},
	{
		selector: null,
		title: "Days and entries",
		description:
			"MemoNest organizes your data into journals, days, and entries.<br>Each journal holds the configuration of the forms you fill out, and each day in the journal holds the values you submitted using those forms.",
	},
	{
		selector: '[data-tour="add-journal"]',
		title: "Start with a journal",
		description:
			"Select the plus button to create your first journal.<br>You can create as many journals as you like.",
	},
	{
		selector: '[data-tour="nav-entries"]',
		title: "Journal",
		description: "Open a journal here to see its days and make new entries.",
	},
	{
		selector: '[data-tour="nav-data"]',
		title: "Data",
		description: "Download all your journal data as a file.",
	},
	{
		selector: '[data-tour="nav-config"]',
		title: "Configure",
		description: "Configure the forms in each journal and add new forms.",
	},
	{
		selector: '[data-tour="nav-settings"]',
		title: "Settings",
		description:
			"Pick a theme, turn animations or reminders on or off, and manage your account.<br>Show the tours again from here.",
	},
	{
		selector: '[data-tour="sync"]',
		title: "Sync status",
		description:
			"Shows if this device can reach your MemoNest server.<br>Select it to try a sync again.",
	},
];

// Steps anchored to a journal's days list.
const ENTRIES_SPOTS: TourSpot[] = [
	{
		selector: null,
		title: "The Journal",
		description:
			"This area shows every day with a submission in this journal.<br>New days go at the bottom, and older days load above them as you scroll up.",
	},
	{
		selector: null,
		title: "Daily / Quick forms",
		description:
			"In MemoNest, a day holds everything you submit for <b>Daily</b> and <b>Quick</b> forms on that date.<br><b>Daily</b> forms hold one set of values per day, and submitting a daily form updates the values for the day.<br><b>Quick</b> forms hold any number of submitted values per day, and submitting a quick form adds a new set to the list.",
	},
	{
		selector: '[data-tour="fab-daily"]',
		title: "Daily entry",
		description:
			"Select the sun icon to add a daily entry.<br>You can leave some fields blank and fill them in later in the day.<br>The values can be updated at any time.",
		side: "top",
		align: "start",
	},
	{
		selector: '[data-tour="fab-quick"]',
		title: "Quick entry",
		description:
			"Select the lightning icon to add a quick entry.<br>You can add as many quick entries as you want, and each one is timestamped.",
		side: "top",
		align: "end",
	},
	{
		selector: '[data-tour="entries-journal"]',
		title: "Switch journal",
		description:
			"Pick another journal to see its days or add new entries to it.",
		side: "bottom",
		align: "center",
	},
	{
		selector: '[data-tour="entries-display"]',
		title: "Change the view",
		description: "Show the days as a list, a grid, or a calendar.",
		side: "bottom",
		align: "center",
	},
];

// Steps anchored to a journal's configuration overview.
const CONFIG_SPOTS: TourSpot[] = [
	{
		selector: null,
		title: "Configure your journal",
		description:
			"Journals can be configured with any number of daily and quick forms.<br>Daily forms hold one entry for each day, and quick forms hold any number of entries each day.<br>Use this area to add, remove, and change the forms in this journal.",
	},
	{
		selector: '[data-tour="config-journal"]',
		title: "This journal",
		description:
			"This card shows the journal name and its form counts.<br>You can switch to configuring a different journal, or use the three-dot menu to delete this one.",
		side: "bottom",
		align: "center",
	},
	{
		selector: '[data-tour="config-kind"]',
		title: "Daily and quick forms",
		description:
			"Daily forms hold one entry for each day, and quick forms hold any number of entries each day.<br>Switch between the two kinds here. Each side shows how many forms it holds.",
		side: "bottom",
		align: "center",
	},
	{
		selector: '[data-tour="config-reset-time"]',
		title: "Daily reset time",
		description:
			"Set the time when daily forms move to the next day.<br>With 02:00, a form opened at 01:05 still belongs to the previous day.<br>With 22:00, a form opened at 23:05 already belongs to the next day.",
		side: "bottom",
		align: "center",
	},
	{
		selector: '[data-tour="config-forms"]',
		title: "Pick a form to edit",
		description:
			"This list holds the forms of the chosen kind (daily/quick).<br>Select a form to open it in the form editor, where you can change its fields.<br>Use the three-dot button on a form to delete it.<br>Changed forms show a badge. Use the Save button above the list to keep all changes for this kind of form (daily/quick).",
		side: "bottom",
		align: "center",
	},
	{
		selector: '[data-tour="config-new"]',
		title: "Add a form",
		description:
			"Start a new blank form, or use a preset.<br>The new form opens in the form editor so you can change its fields before you save it.",
		side: "top",
		align: "center",
	},
];

// Steps anchored to the form editor, where one form's details, groups and
// fields are changed. Steps whose anchor is hidden at this width are dropped,
// so the same list works on desktop and on a phone.
const FORM_EDITOR_SPOTS: TourSpot[] = [
	{
		selector: null,
		title: "The form editor",
		description:
			"This is the second part of the configuration area.<br>Here you change the groups, fields and details of the form you picked.<br>Your changes here are not applied until you save them.",
	},
	{
		selector: '[data-tour="editor-header"]',
		title: "Form header and Save",
		description:
			"The header shows the form name, its kind and the journal it belongs to.<br>Select All forms to go back to the form list.<br>Select Save to keep your changes. All forms of this kind save together.",
		side: "bottom",
		align: "center",
	},
	{
		selector: '[data-tour="editor-rail"]',
		title: "Other forms",
		description:
			"Use this side list to switch between daily and quick forms, open another form, or add a new one (these are equivalent to the similar buttons on the previous configuration screen).<br>You can also change the journal here. A dot marks a form with changes that are not saved.",
		side: "right",
		align: "start",
	},
	{
		selector: '[data-tour="editor-details"]',
		title: "Form details",
		description: "Set the form name and icon here.",
		side: "right",
		align: "start",
	},
	{
		selector: '[data-tour="editor-outline"]',
		title: "Groups and fields",
		description:
			"A form is made of groups, and each group holds fields.<br>Add a group below the list, and use the plus button in a group header to add a field to it.<br>Drag a handle to move a group or field to a new place.<br>Select a field to open its settings.",
		side: "right",
		align: "start",
	},
	{
		selector: '[data-tour="editor-inspector"]',
		title: "Field settings",
		description:
			"The settings of the selected field show here.<br>Change the field name and type, choose which answers it offers, and set if it shows in the entries list.<br>Select Remove field to delete it.",
		side: "left",
		align: "start",
	},
];

const SCREEN_TOURS: Record<TourScreen, ScreenTour> = {
	journals: {
		readySelector: '[data-tour="add-journal"]',
		spots: JOURNALS_SPOTS,
	},
	entries: {
		readySelector: '[data-tour="entries-journal"]',
		spots: ENTRIES_SPOTS,
	},
	config: {
		readySelector: '[data-tour="config-forms"]',
		spots: CONFIG_SPOTS,
	},
	formEditor: {
		readySelector: '[data-tour="editor-outline"]',
		spots: FORM_EDITOR_SPOTS,
	},
};

function buildSteps(spots: TourSpot[]): DriveStep[] {
	const steps: DriveStep[] = [];
	for (const spot of spots) {
		let element: Element | null = null;
		if (spot.selector !== null) {
			element = visibleElement(spot.selector);
			if (!element) continue;
		}
		const inDock = element?.closest(".nav-bar") != null;
		const isNavItem = spot.selector?.startsWith('[data-tour="nav-') ?? false;
		const isFab =
			spot.selector === '[data-tour="add-journal"]' ||
			(spot.selector?.startsWith('[data-tour="fab-') ?? false);
		const popover: Popover = {
			title: spot.title,
			description: spot.description,
			side:
				spot.side ?? (inDock || isFab ? "top" : isNavItem ? "right" : "bottom"),
			align:
				spot.align ??
				(inDock ? "center" : isFab ? "end" : isNavItem ? "start" : "center"),
		};
		steps.push({ element: element ?? undefined, popover });
	}
	return steps;
}

let activeDriver: Driver | null = null;
let activeScreen: TourScreen | null = null;

// Distance in px between the spotlighted element and its ring.
const RING_PADDING = 12;
const RING_RADIUS = 10;
const RING_CLASS = "memonest-tour-ring";
const SVG_NS = "http://www.w3.org/2000/svg";

// Draws the ring as a rect in the tour overlay SVG. The overlay sits above the
// page, so the ring paints above everything the overlay covers. Tracking the
// element every frame keeps the ring in step with smooth scrolling and the
// overlay's own movement animation.
function trackRing(tour: Driver): () => void {
	const ring = document.createElementNS(SVG_NS, "rect");
	ring.setAttribute("class", RING_CLASS);
	ring.setAttribute("rx", String(RING_RADIUS));
	ring.setAttribute("ry", String(RING_RADIUS));
	ring.setAttribute("aria-hidden", "true");
	ring.style.display = "none";

	let lastScrollAt = 0;
	const handleScroll = () => {
		lastScrollAt = performance.now();
	};
	window.addEventListener("scroll", handleScroll, true);

	let frame = 0;
	const update = () => {
		const overlay = document.querySelector<SVGSVGElement>("svg.driver-overlay");
		if (!overlay) {
			frame = requestAnimationFrame(update);
			return;
		}
		if (ring.parentNode !== overlay) overlay.appendChild(ring);

		const element = tour.getActiveElement();
		const rect = element?.getBoundingClientRect();
		const visible =
			!!element &&
			element.id !== "driver-dummy-element" &&
			!!rect &&
			rect.width + rect.height > 0 &&
			element.getClientRects().length > 0;
		if (!visible || !rect) {
			ring.style.display = "none";
		} else {
			ring.style.display = "";
			ring.setAttribute("x", String(rect.left - RING_PADDING));
			ring.setAttribute("y", String(rect.top - RING_PADDING));
			ring.setAttribute("width", String(rect.width + RING_PADDING * 2));
			ring.setAttribute("height", String(rect.height + RING_PADDING * 2));
		}
		// Sliding the ring would lag behind during a scroll; jump instead.
		ring.style.transition =
			performance.now() - lastScrollAt < 150 ? "none" : "";
		frame = requestAnimationFrame(update);
	};
	frame = requestAnimationFrame(update);

	return () => {
		cancelAnimationFrame(frame);
		window.removeEventListener("scroll", handleScroll, true);
		ring.remove();
	};
}

const READY_TIMEOUT_MS = 5_000;
const READY_POLL_MS = 100;

function delay(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

// Waits for a screen's anchor to render. Views load their data after mount,
// so a tour started on navigation would otherwise miss the loaded anchors.
async function waitForReady(
	selector: string,
	shouldCancel: () => boolean,
): Promise<boolean> {
	const deadline = Date.now() + READY_TIMEOUT_MS;
	while (Date.now() < deadline) {
		if (shouldCancel()) return false;
		if (visibleElement(selector)) return true;
		await delay(READY_POLL_MS);
	}
	return false;
}

// Starts the tour for a screen, or does nothing if one is already running, the
// screen's tour was seen, or the screen's anchor never rendered. The seen flag
// is written when the tour closes for any reason: done, skip, or Escape.
export async function startScreenTour(
	screen: TourScreen,
	shouldCancel: () => boolean = () => false,
): Promise<boolean> {
	if (activeDriver) return true;
	if (await hasSeenScreenTour(screen)) return true;

	const tourConfig = SCREEN_TOURS[screen];
	if (!(await waitForReady(tourConfig.readySelector, shouldCancel))) {
		return false;
	}
	if (activeDriver || shouldCancel()) return false;

	let stopRing = () => {};
	const tour = driver({
		steps: buildSteps(tourConfig.spots),
		showProgress: true,
		showButtons: ["next", "previous", "close"],
		nextBtnText: "Next",
		prevBtnText: "Back",
		doneBtnText: "Done",
		closeBtnLabel: "Close tour",
		// Leaves room for the animated ring around the spotlighted element.
		stagePadding: 20,
		allowClose: true,
		// The spotlight hole lets pointer events reach the page; this makes the
		// highlighted element non-clickable so only the tour controls respond.
		disableActiveInteraction: true,
		overlayClickBehavior: "none",
		animate: true,
		smoothScroll: true,
		popoverClass: "memonest-tour",
		onPopoverRender(popover) {
			// Match the app's dialog close button: a lucide X in the corner.
			popover.closeButton.innerHTML =
				'<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
		},
		onDestroyed() {
			stopRing();
			const finishedScreen = activeScreen;
			activeDriver = null;
			activeScreen = null;
			if (finishedScreen) void markScreenTourSeen(finishedScreen);
		},
	});

	activeDriver = tour;
	activeScreen = screen;
	stopRing = trackRing(tour);
	tour.drive();
	return true;
}
