<script lang="ts">
import { defineComponent } from "vue";
import { toast } from "vue-sonner";
import { errorMessage } from "@/lib/errors";
import * as repository from "@/lib/repository";
import { getPref, setPref } from "@/lib/preferences";
import { submissionIsFilled } from "@/lib/formConfig";
import { seedJournalDays } from "@/lib/seedDebugData";
import { useDebugModeStore } from "@/stores/debugMode";
import { Button } from "@/components/ui/button";
import { Bug, Library, X } from "@lucide/vue";
import {
	AnimatePresence,
	MotionSpan,
	SETTLE_SPRING,
	animatedTransition,
	exitTransition,
} from "@/lib/motion";
import FloatingActionButton from "@/components/FloatingActionButton.vue";
import FormIcon from "@/components/FormIcon.vue";
import ErrorState from "@/components/ErrorState.vue";
import PageTransition from "@/components/PageTransition.vue";
import FadeTransition from "@/components/FadeTransition.vue";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	DISPLAY_MODES,
	DISPLAY_MODE_PREF_KEY,
	resolveDisplayMode,
} from "../journals/displayModes";
import {
	FORM_SELECTION_MECHANISMS,
	FORM_SELECTION_PREF_KEY,
	resolveFormSelection,
} from "../journals/formSelection";
import type { DailyFormProgress } from "../journals/formSelection";
import { formsFor } from "@shared/forms";
import type {
	DayRecordListItem,
	FormConfiguration,
	JournalConfiguration,
	JournalListItem,
} from "@shared/types";

// Entries arrive newest-first in pages so the first paint never waits on a
// whole-journal scan: the newest page rides along with the header reads, and
// older pages stream in above it. Every display mode reads the list
// oldest-to-newest, so the most recent entries sit at the bottom and the
// viewport follows that edge as the pages land. The stagger animation starts at
// the newest entry and walks back through the older ones, so the pages read as
// one cascade rather than a series of jumps.
const FIRST_BATCH_LIMIT = 40;
const TAIL_BATCH_LIMIT = 100;
// How close to the bottom of the list counts as being at it. Within this the
// viewport stays pinned to the most recent entries; scrolling further up
// detaches it until the user returns to the bottom.
const STICK_TO_BOTTOM_PX = 64;

export default defineComponent({
	name: "JournalEntriesView",
	components: {
		Button,
		Select,
		SelectContent,
		SelectItem,
		SelectTrigger,
		SelectValue,
		Library,
		X,
		Bug,
		FormIcon,
		AnimatePresence,
		MotionSpan,
		FloatingActionButton,
		ErrorState,
		PageTransition,
		FadeTransition,
	},
	props: {
		journalId: { type: String, required: true },
	},
	data() {
		return {
			journal: null as JournalConfiguration | null,
			journals: [] as JournalListItem[],
			// null until the first page lands: an empty array here would read as
			// "no entries yet" and flash the empty state ahead of the data.
			entries: null as DayRecordListItem[] | null,
			// Bumped whenever a load starts or the view unmounts, so a tail loop
			// still draining an earlier journal stops before its pages can land
			// in this one's list.
			loadGeneration: 0,
			// Whether the viewport stays pinned to the bottom of the list, where
			// the most recent entries are. Starts on so a load follows from its
			// first page; the scroll handler detaches while the user is scrolled
			// up into the list and reattaches when they return to the bottom.
			stickToBottom: true,
			// The layout scroller the scroll handler is attached to; kept so the
			// listener is removed from the exact element it was added to.
			scrollerEl: null as Element | null,
			seeding: false,
			error: null as string | null,
			displayModeId: DISPLAY_MODES[0].id,
			formSelectionId: FORM_SELECTION_MECHANISMS[0].id,
			debugStore: useDebugModeStore(),
			// The multi-form chooser. It is only populated when the tapped kind
			// has more than one form, so the single-form path stays one tap.
			pickerOpen: false,
			pickerType: "daily" as "daily" | "quick",
			pickerForms: [] as FormConfiguration[],
			// Daily forms that already have an entry today, so selecting one edits
			// it instead of starting blank.
			pickerFilledFormIds: [] as string[],
			// Today's filled-field counts for each daily form in the chooser.
			pickerDailyProgress: {} as Record<string, DailyFormProgress>,
		};
	},
	computed: {
		displayModes() {
			return DISPLAY_MODES;
		},
		displayMode() {
			return resolveDisplayMode(this.displayModeId);
		},
		formSelection() {
			return resolveFormSelection(this.formSelectionId);
		},
		// The entry buttons morph between their glyph and the close glyph:
		// the outgoing icon spins out while fading, the incoming one spins
		// in from the other direction while fading back up, the two
		// crossfading at the same time rather than one after the other.
		fabIconHidden() {
			return { opacity: 0, rotate: -90 };
		},
		fabIconVisible() {
			return { opacity: 1, rotate: 0 };
		},
		fabIconExit() {
			return {
				opacity: 0,
				rotate: 90,
				transition: exitTransition(),
			};
		},
		fabIconTransition() {
			return animatedTransition(SETTLE_SPRING);
		},
	},
	watch: {
		journalId: {
			immediate: true,
			handler() {
				void this.loadJournal();
			},
		},
	},
	mounted() {
		void this.restoreDisplayMode();
		void this.restoreFormSelection();
		// The scroller belongs to AppLayout and outlives this view, so the
		// follow state has to be maintained from scroll events here.
		this.scrollerEl = this.scroller();
		this.scrollerEl?.addEventListener("scroll", this.onScroll, { passive: true });
	},
	beforeUnmount() {
		// Retires a tail loop that would otherwise keep fetching pages for a
		// view that is no longer on screen.
		this.loadGeneration += 1;
		this.scrollerEl?.removeEventListener("scroll", this.onScroll);
	},
	methods: {
		// Restore the persisted display mode the user last picked.
		async restoreDisplayMode() {
			this.displayModeId = await getPref(
				DISPLAY_MODE_PREF_KEY,
				DISPLAY_MODES[0].id,
			);
		},
		// Restore the persisted form selection mechanism the user last picked.
		async restoreFormSelection() {
			this.formSelectionId = await getPref(
				FORM_SELECTION_PREF_KEY,
				FORM_SELECTION_MECHANISMS[0].id,
			);
		},
		async loadJournal() {
			const generation = ++this.loadGeneration;
			this.journal = null;
			this.entries = null;
			this.error = null;
			this.pickerOpen = false;
			// A fresh load follows the list from its first page.
			this.stickToBottom = true;
			try {
				// Repository reads converge with the server before the local
				// store is read, so entries added elsewhere appear here. The
				// three reads are independent, so they are issued together:
				// httpBatchLink coalesces them into a single round-trip instead
				// of paying one per read. Only the newest page of entries travels
				// with them; older pages stream in below the first paint, so no
				// loading screen is needed.
				const [journals, journal, firstPage] = await Promise.all([
					repository.listJournals(),
					repository.getJournalConfig({ journalId: this.journalId }),
					repository.listDayRecords({
						journalId: this.journalId,
						limit: FIRST_BATCH_LIMIT,
					}),
				]);
				// A journal switch while this load was in flight owns the view
				// now; these results are not its list.
				if (generation !== this.loadGeneration) return;
				this.journals = journals;
				this.journal = journal;
				// The store pages newest-first, but the list reads oldest-to-
				// newest with the most recent entries at the bottom, so the page
				// is turned around before it lands.
				this.entries = [...firstPage].reverse();
				// The entries are in hand, so pull the viewport to their bottom
				// edge along with the first page; the older pages then stream in
				// above, each riding that edge as it goes.
				await this.rideToBottom(generation);
				if (generation !== this.loadGeneration) return;
				// Only a full first page can have older entries after it.
				if (firstPage.length >= FIRST_BATCH_LIMIT) {
					void this.loadRemainingEntries(
						this.journalId,
						firstPage[firstPage.length - 1].fileName,
						generation,
					);
				}
			} catch (error) {
				if (generation !== this.loadGeneration) return;
				this.error = errorMessage(error);
			}
		},
		// Streams older entries in above the first page. Pages skip prepareRead
		// (the first page's converged burst already paid that), and each page
		// lands as one patch so its rows mount together and the staggered
		// springs keep their rhythm instead of restarting per row. The cursor is
		// the oldest row loaded so far; each page walks back from it into the
		// journal's past.
		async loadRemainingEntries(
			journalId: string,
			cursor: string,
			generation: number,
		) {
			try {
				while (true) {
					const page = await repository.listDayRecordsContinued({
						journalId,
						cursor,
						limit: TAIL_BATCH_LIMIT,
					});
					// The view switched away while the round trip was in flight;
					// these rows belong to the previous journal's list.
					if (generation !== this.loadGeneration) return;
					const lastFileName = page[page.length - 1]?.fileName;
					// A page that cannot advance the cursor would repeat forever.
					if (page.length === 0 || lastFileName === undefined) break;
					if (lastFileName === cursor) break;
					// Older rows belong above the loaded ones, so the page runs
					// back and prepends. While the viewport is following the
					// list, the recent bottom edge is pulled back into view
					// after each prepend.
					const olderFirst = [...page].reverse();
					this.entries = [...olderFirst, ...(this.entries ?? [])];
					cursor = lastFileName;
					await this.rideToBottom(generation);
					if (generation !== this.loadGeneration) return;
					// The store fills every page to the limit when rows remain,
					// so a short page is the end of the journal.
					if (page.length < TAIL_BATCH_LIMIT) break;
				}
			} catch (error) {
				// The first page is already on screen; losing the tail to a
				// dropped connection must not replace the list with an error page.
				if (generation === this.loadGeneration) {
					toast.error(errorMessage(error));
				}
			}
		},
		// The select value arrives as reka-ui's loose model value union; coerce
		// rather than fight the emitted type.
		switchJournal(value: unknown) {
			const journalId = typeof value === "string" ? value : "";
			if (journalId === "" || journalId === this.journalId) return;
			this.$router.push({
				name: "journalEntries",
				params: { journalId },
			});
		},
		async changeDisplayMode(value: unknown) {
			if (typeof value !== "string") return;
			this.displayModeId = value;
			await setPref(DISPLAY_MODE_PREF_KEY, value);
		},
		backToJournal() {
			// all=1 opts out of the journals entry's resume so this lands on the
			// grid instead of the journal being left behind.
			this.$router.push({ name: "entries", query: { all: "1" } });
		},
		// The scroll container AppLayout puts this view in. Null before mount
		// or outside the expected layout; callers treat that as "nothing to
		// follow".
		scroller(): Element | null {
			const root = this.$el as Element | null;
			return root?.closest("main") ?? null;
		},
		// Keeps the recent entries in view: when the viewport is following the
		// list, its bottom edge is pulled back into place once the new rows have
		// mounted. A no-op once the user is scrolled up into the list, which
		// leaves their reading position untouched.
		async rideToBottom(generation: number): Promise<void> {
			const scrollerEl = this.scrollerEl;
			if (!this.stickToBottom || scrollerEl === null) return;
			await this.$nextTick();
			if (generation !== this.loadGeneration) return;
			scrollerEl.scrollTop = scrollerEl.scrollHeight;
		},
		// The ride to the bottom lands at zero distance, so following survives
		// the viewport's own scrolling; only a scroll up into the list, past
		// the threshold, detaches it until the user comes back to the bottom.
		onScroll() {
			const scrollerEl = this.scrollerEl;
			if (scrollerEl === null) return;
			const distanceFromBottom =
				scrollerEl.scrollHeight -
				scrollerEl.scrollTop -
				scrollerEl.clientHeight;
			this.stickToBottom = distanceFromBottom <= STICK_TO_BOTTOM_PX;
		},
		// The entry buttons route through here so the radial mechanism can turn
		// the pressed button into the chooser's dismiss control: while its arc
		// is open, tapping that button again dismisses instead of reopening.
		// The sheet keeps its own dismiss, so its buttons never change.
		onFabButton(entryType: "daily" | "quick") {
			if (this.fabShowsClose(entryType)) {
				this.pickerOpen = false;
				return;
			}
			this.openForm(entryType);
		},
		// Whether the entry button currently doubles as the radial chooser's
		// dismiss control: the radial mechanism is active and its arc, opened
		// from this button, is on screen.
		fabShowsClose(entryType: "daily" | "quick"): boolean {
			return (
				this.formSelection.id === "radial" &&
				this.pickerOpen &&
				this.pickerType === entryType
			);
		},
		// The accessible name follows the visible glyph: the add-entry action,
		// or dismissing the radial chooser while it shows the close icon.
		fabLabel(entryType: "daily" | "quick"): string {
			if (this.fabShowsClose(entryType)) return "Close form picker";
			return entryType === "daily" ? "Daily entry" : "Quick entry";
		},
		// The button shows the setup glyph (sun for daily, lightning bolt for
		// quick) unless the journal has exactly one form of that kind. Then it
		// shows that form's icon, since the button opens it directly.
		fabIcon(entryType: "daily" | "quick"): string {
			const fallback = entryType === "daily" ? "sun" : "zap";
			if (!this.journal) return fallback;
			const forms = formsFor(this.journal, entryType);
			if (forms.length !== 1) return fallback;
			return forms[0].icon ?? fallback;
		},
		// The entry buttons keep their meaning: one form of that kind opens
		// immediately, several open the chooser, and none offers the configurator
		// instead of a dead end.
		openForm(entryType: "daily" | "quick") {
			if (!this.journal) return;
			const forms = formsFor(this.journal, entryType);
			if (forms.length === 0) {
				toast.error(`No ${entryType} forms in this journal`, {
					action: {
						label: "Configure",
						onClick: () => {
							// This journal's forms, not the last form the device
							// remembered, which may belong to another journal.
							void this.$router.push({
								name: "formConfig",
								params: { journalId: this.journalId },
							});
						},
					},
				});
				return;
			}
			if (forms.length === 1) {
				this.openFormById(entryType, forms[0].id);
				return;
			}
			this.pickerType = entryType;
			this.pickerForms = forms;
			this.pickerFilledFormIds = [];
			this.pickerDailyProgress = {};
			this.pickerOpen = true;
			if (entryType === "daily") void this.loadTodayFilledForms();
		},
		// Progress counts are only needed by the chooser, and only for daily forms,
		// so this read happens when the chooser opens. A failed read just drops the
		// counts: the rows still open the forms.
		async loadTodayFilledForms() {
			try {
				const record = await repository.getDayRecord({
					journalId: this.journalId,
					date: this.todayDateString(),
				});
				// The chooser may have been dismissed or reopened for the other kind
				// while the read was in flight.
				if (!this.pickerOpen || this.pickerType !== "daily") return;
				const entriesByForm = new Map(
					record.dailyFormEntries.map((entry) => [entry.formId, entry]),
				);
				const progress: Record<string, DailyFormProgress> = {};
				for (const form of this.pickerForms) {
					const fields = form.groups.flatMap((group) => group.fields);
					const entry = entriesByForm.get(form.id);
					const filled = entry
						? fields.filter((field) => {
								const submission = entry.submissions.find(
									(candidate) => candidate.fieldId === field.id,
								);
								return (
									submission !== undefined &&
									submissionIsFilled(field, submission.value)
								);
							}).length
						: 0;
					progress[form.id] = { filled, total: fields.length };
				}
				this.pickerFilledFormIds = record.dailyFormEntries.map(
					(entry) => entry.formId,
				);
				this.pickerDailyProgress = progress;
			} catch {
				// Progress is an enhancement; an unreachable record leaves it off.
			}
		},
		selectPickerForm(form: FormConfiguration) {
			this.pickerOpen = false;
			// An already-filled daily form reopens that entry for editing rather
			// than starting a second one.
			if (
				this.pickerType === "daily" &&
				this.pickerFilledFormIds.includes(form.id)
			) {
				void this.$router.push({
					name: "journalForm",
					params: {
						journalId: this.journalId,
						entryType: "daily",
						formId: form.id,
						date: this.todayDateString(),
					},
				});
				return;
			}
			this.openFormById(this.pickerType, form.id);
		},
		openFormById(entryType: "daily" | "quick", formId: string) {
			this.$router.push({
				name: "journalForm",
				params: { journalId: this.journalId, entryType, formId },
			});
		},
		todayDateString(): string {
			const today = new Date();
			const yyyy = today.getFullYear();
			const mm = String(today.getMonth() + 1).padStart(2, "0");
			const dd = String(today.getDate()).padStart(2, "0");
			return `${yyyy}-${mm}-${dd}`;
		},
		async deleteEntry(entry: DayRecordListItem) {
			if (!this.journal || !this.entries) return;
			try {
				await repository.deleteDayRecord({
					dayRecordId: entry.id,
				});
				this.entries = this.entries.filter((e) => e.id !== entry.id);
			} catch (error) {
				// The list stays up with the row still in it: a failed delete is
				// an action failure, not a page failure.
				toast.error(errorMessage(error));
			}
		},
		// Debug-only: backfills a year of days (today and the preceding ones)
		// with randomly generated entries. Days that already have data are
		// skipped.
		async seedDebugData() {
			if (!this.journal) return;
			this.seeding = true;
			this.error = null;
			try {
				// The tail pages may still be streaming in; read the journal's
				// full list so a day that exists but has not arrived yet is
				// skipped rather than overwritten by seeded data.
				const current = await repository.listDayRecords({
					journalId: this.journalId,
				});
				const existingDates = new Set(current.map((e) => e.date));
				const seeded = await seedJournalDays(
					this.journalId,
					this.journal,
					existingDates,
				);
				toast.success(
					seeded > 0
						? `Seeded ${seeded} day${seeded === 1 ? "" : "s"} of data.`
						: "Every day already has an entry.",
				);
				await this.loadJournal();
			} catch (error) {
				const message = errorMessage(error);
				this.error = message;
				toast.error(`Could not seed data: ${message}`);
			} finally {
				this.seeding = false;
			}
		},
	},
});
</script>

<template>
	<PageTransition class="page">
		<!-- Sticky to the scroller in AppLayout's <main>, so the journal and
		     display-mode selects stay reachable while the entries scroll
		     beneath. The controls sit in a card lifted off the list by a border
		     and shadow, with no backdrop of its own around the card. -->
		<header
			v-if="journals.length > 0"
			class="sticky top-0 z-10 w-full py-3"
		>
			<div
				class="-mx-3 flex flex-nowrap items-start gap-3 rounded-xl border border-border bg-card p-3 shadow-md"
			>
				<Button
					variant="outline"
					size="icon"
					aria-label="Back to journals"
					@click="backToJournal"
				>
					<Library />
				</Button>

				<div
					class="flex min-w-0 flex-1 flex-col items-start gap-1"
					data-tour="entries-journal"
				>
					<Select :model-value="journalId" @update:model-value="switchJournal">
						<SelectTrigger class="w-full" aria-label="Journal">
							<SelectValue placeholder="Select journal" />
						</SelectTrigger>
						<SelectContent>
							<SelectItem
								v-for="journal in journals"
								:key="journal.id"
								:value="journal.id"
							>
								{{ journal.name }}
							</SelectItem>
						</SelectContent>
					</Select>
				</div>

				<div class="flex min-w-0 flex-1 items-start justify-end gap-3">
					<Button
						v-if="debugStore.enabled && journal"
						variant="outline"
						class="shrink-0"
						:disabled="seeding"
						@click="seedDebugData"
					>
						<Bug class="size-4" />
						{{ seeding ? "Seeding…" : "Seed a year" }}
					</Button>

					<div class="min-w-0 flex-1" data-tour="entries-display">
						<Select
							:model-value="displayModeId"
							@update:model-value="changeDisplayMode"
						>
							<SelectTrigger class="w-full" aria-label="Display mode">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem
									v-for="mode in displayModes"
									:key="mode.id"
									:value="mode.id"
								>
									{{ mode.label }}
								</SelectItem>
							</SelectContent>
						</Select>
					</div>
				</div>
			</div>
		</header>

		<template v-if="error">
			<FadeTransition>
				<ErrorState
					:error="error"
					action-label="Back to journals"
					@action="backToJournal"
				/>
			</FadeTransition>
		</template>

		<!-- Entries stay null until the first page lands, so the mode component
		     mounts once with data in hand: no loading screen, and no empty state
		     flashing ahead of the rows. -->
		<template v-else-if="journal && entries">
			<FadeTransition :key="displayModeId">
				<component
					:is="displayMode.component"
					:journal="journal"
					:entries="entries"
					@delete="deleteEntry"
				/>
			</FadeTransition>
		</template>
			<!-- Anchored to the layout's content container (SidebarInset) through
	     PageTransition's overlay slot, so the buttons stay inside the view
	     area, clear of the sidebar and nav dock, and outside the animated
	     section whose transform would otherwise become their containing
	     block. Kept visible regardless of load state. -->
		<template #overlay>
			<!-- The multi-form chooser, resolved from the stored form selection
		     mechanism so future mechanisms plug in through the registry without
		     touching this view. It lives beside the buttons (rather than above
		     them) so anchored mechanisms like the radial arc share the buttons'
		     containing block; portalled ones like the sheet are unaffected. -->
			<component
				:is="formSelection.component"
				:open="pickerOpen"
				:entry-type="pickerType"
				:forms="pickerForms"
				:filled-form-ids="pickerFilledFormIds"
				:daily-progress="pickerDailyProgress"
				@update:open="pickerOpen = $event"
				@select="selectPickerForm"
			/>
			<FloatingActionButton
				:label="fabLabel('daily')"
				position="left"
				data-tour="fab-daily"
				@click="onFabButton('daily')"
			>
				<AnimatePresence mode="popLayout" :initial="false">
					<MotionSpan
						:key="fabShowsClose('daily') ? 'close' : 'daily'"
						class="flex items-center justify-center"
						:initial="fabIconHidden"
						:animate="fabIconVisible"
						:exit="fabIconExit"
						:transition="fabIconTransition"
					>
						<X v-if="fabShowsClose('daily')" class="size-8" />
						<FormIcon v-else :icon="fabIcon('daily')" class="size-8" />
					</MotionSpan>
				</AnimatePresence>
			</FloatingActionButton>
			<FloatingActionButton
				:label="fabLabel('quick')"
				data-tour="fab-quick"
				@click="onFabButton('quick')"
			>
				<AnimatePresence mode="popLayout" :initial="false">
					<MotionSpan
						:key="fabShowsClose('quick') ? 'close' : 'quick'"
						class="flex items-center justify-center"
						:initial="fabIconHidden"
						:animate="fabIconVisible"
						:exit="fabIconExit"
						:transition="fabIconTransition"
					>
						<X v-if="fabShowsClose('quick')" class="size-8" />
						<FormIcon v-else :icon="fabIcon('quick')" class="size-8" />
					</MotionSpan>
				</AnimatePresence>
			</FloatingActionButton>
		</template>
	</PageTransition>
</template>
