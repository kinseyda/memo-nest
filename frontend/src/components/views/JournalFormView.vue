<script lang="ts">
import { defineComponent } from "vue";
import { toast } from "vue-sonner";
import { errorMessage } from "@/lib/errors";
import * as repository from "@/lib/repository";
import {
	formConfigurationsDiffer,
	hasOptions,
	snapshotFormConfiguration,
} from "@/lib/formConfig";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { CalendarClock, Clock, Save, X } from "@lucide/vue";
import FormField from "../fields/FormField.vue";
import type { FieldModelValue } from "../fields";
import FloatingActionButton from "@/components/FloatingActionButton.vue";
import LoadingState from "@/components/LoadingState.vue";
import ErrorState from "@/components/ErrorState.vue";
import PageTransition from "@/components/PageTransition.vue";
import FadeTransition from "@/components/FadeTransition.vue";
import { FieldType } from "@shared/types";
import { findJournalForm, formsFor } from "@shared/forms";
import { randomUUID } from "@shared/uuid";
import {
	dailyFormDateForJournal,
	formatDateKey,
	formatTimeOfDay,
} from "@shared/time";
import type {
	DayRecord,
	FormFieldConfiguration,
	FormConfiguration,
	FormEntry,
	JournalConfiguration,
} from "@shared/types";

// Day records are keyed by YYYY-MM-DD; anything else in the route falls back
// to today instead of asking the repository for an impossible date.
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// The picker's clock value, which the quick entry stamp extends with seconds.
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export default defineComponent({
	name: "JournalFormView",
	components: {
		Button,
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle,
		Input,
		Label,
		Spinner,
		FormField,
		CalendarClock,
		Clock,
		Save,
		X,
		FloatingActionButton,
		LoadingState,
		ErrorState,
		PageTransition,
		FadeTransition,
	},
	props: {
		journalId: { type: String, required: true },
		entryType: { type: String, required: true },
		// The form being answered. Links always pass it; a route that omits it
		// resolves to the journal's only form of that kind.
		formId: { type: String, default: "" },
		// The day to write, set when editing an existing entry. Absent for a
		// new entry, which starts on today and can be moved back in the form.
		date: { type: String, default: "" },
	},
	data() {
		return {
			journal: null as JournalConfiguration | null,
			// The day the answers will be filed under. The picker moves it back
			// from today; the route's date seeds it when an existing entry is
			// opened.
			entryDateValue: DATE_PATTERN.test(this.date)
				? this.date
				: formatDateKey(new Date()),
			// Live form state keyed by field id: text binds as text, numbers
			// bind natively, booleans as booleans, multiselects and pill boxes
			// as option lists.
			fieldValues: {} as Record<string, FieldModelValue>,
			// The clock the quick form will stamp onto its entry. Ticking it
			// keeps the heading honest while the user fills the form, and the
			// same value is what submitEntry stores.
			submissionTime: formatTimeOfDay(),
			timeTimer: null as ReturnType<typeof setInterval> | null,
			// True once the user has picked a moment by hand. The clock then
			// stops following the wall clock, so the picked value is not
			// overwritten a second later; "Use now"/"Use today" clears it.
			clockLocked: false,
			// The picker's drafts. They only reach the entry on apply, so
			// dismissing the dialog leaves the date and time untouched.
			pickerOpen: false,
			draftDate: "",
			draftTime: "",
			// True while the newly picked day's entry is being read, so a save
			// cannot land with answers that belong to the previous day.
			switchingDate: false,
			// The stored entry being edited, kept so the form can offer the
			// configuration it was submitted with.
			submittedEntry: null as FormEntry | null,
			// True while the form shows the configuration captured with the
			// entry instead of the journal's current one.
			showHistoricForm: false,
			loading: false,
			submitting: false,
			error: null as string | null,
		};
	},
	computed: {
		formEntryType(): "daily" | "quick" {
			return this.entryType === "daily" ? "daily" : "quick";
		},
		// The form named by the route, or the journal's only form of this kind
		// when the route omits the id. Null when the form was deleted or the
		// route needs a choice the URL did not make.
		formConfiguration(): FormConfiguration | null {
			if (!this.journal) return null;
			const formId =
				this.formId !== ""
					? this.formId
					: formsFor(this.journal, this.formEntryType).length === 1
						? formsFor(this.journal, this.formEntryType)[0].id
						: "";
			return findJournalForm(this.journal, this.formEntryType, formId);
		},
		// The form layout captured with the entry when it was submitted.
		historicFormConfiguration(): FormConfiguration | null {
			return this.submittedEntry?.formConfiguration ?? null;
		},
		// Only an existing submission whose form has changed since offers the
		// history toggle; a new entry has nothing to compare against.
		canToggleHistoricForm(): boolean {
			if (!this.formConfiguration || !this.historicFormConfiguration) {
				return false;
			}
			return formConfigurationsDiffer(
				this.formConfiguration,
				this.historicFormConfiguration,
			);
		},
		// The fields on screen: the captured form while its history is shown,
		// otherwise the live journal configuration.
		activeFormConfiguration(): FormConfiguration | null {
			return this.showHistoricForm && this.historicFormConfiguration
				? this.historicFormConfiguration
				: this.formConfiguration;
		},
		quickEntryId(): string | null {
			const id = this.$route.query.quickEntryId;
			return typeof id === "string" && id !== "" ? id : null;
		},
		isEditingQuick(): boolean {
			return (
				this.formEntryType === "quick" &&
				this.quickEntryId !== null &&
				DATE_PATTERN.test(this.date)
			);
		},
		// A stored entry already sits at the chosen moment: the entry being
		// edited, or a daily form opened on a day that is already filled. It
		// decides the save's wording and where the form lands afterwards.
		isReplacingEntry(): boolean {
			return this.submittedEntry !== null;
		},
		// The moment the save writes. It is the day chosen in the picker, which
		// starts on today.
		entryDate(): string {
			return this.entryDateValue;
		},
		// Describes what the picker can change: a quick entry records a time of
		// day as well as a date.
		momentButtonLabel(): string {
			return this.formEntryType === "quick"
				? "Change the entry's date and time"
				: "Change the entry's date";
		},
		// The heading names the form being answered, so the subheading pins it to
		// its journal and day, plus the capture time for a quick entry.
		formSubheading(): string {
			const formKind = this.formEntryType === "daily" ? "Daily" : "Quick";
			const parts = [
				this.journal?.name ?? "",
				`${formKind} form`,
				this.entryDate,
			];
			if (this.formEntryType === "quick") {
				parts.push(this.submissionTime);
			}
			return parts.filter(Boolean).join(" · ");
		},
	},
	watch: {
		journalId: {
			immediate: true,
			handler() {
				this.loadJournal();
			},
		},
	},
	mounted() {
		this.timeTimer = setInterval(() => {
			// An edited quick entry keeps the time it was originally captured
			// at, and a picked past moment stays put; only a new entry that no
			// one has changed follows the clock.
			if (!this.isEditingQuick && !this.clockLocked) {
				this.submissionTime = formatTimeOfDay();
			}
		}, 1000);
	},
	beforeUnmount() {
		if (this.timeTimer !== null) clearInterval(this.timeTimer);
	},
	methods: {
		async loadJournal() {
			this.loading = true;
			this.journal = null;
			this.error = null;
			this.fieldValues = {};
			this.submittedEntry = null;
			this.showHistoricForm = false;
			// Another journal starts from the route's day at the live clock
			// instead of carrying the previous form's picked moment.
			this.entryDateValue = DATE_PATTERN.test(this.date)
				? this.date
				: formatDateKey(new Date());
			this.submissionTime = formatTimeOfDay();
			this.clockLocked = false;
			this.pickerOpen = false;
			try {
				// The form has to be resolved from the config before the target
				// date's entry can be looked up in it.
				this.journal = await repository.getJournalConfig({
					journalId: this.journalId,
				});
				if (!this.formConfiguration) {
					const forms = formsFor(this.journal, this.formEntryType);
					this.error =
						this.formId !== ""
							? `Form ${this.formId} no longer exists in this journal.`
							: forms.length === 0
								? `This journal has no ${this.formEntryType} forms.`
								: "Go back and open a form from the journal.";
					return;
				}
				// A daily form with no fixed route date opens on the journal's
				// current day, which the daily reset time can shift.
				if (
					this.formEntryType === "daily" &&
					!DATE_PATTERN.test(this.date)
				) {
					this.entryDateValue = this.todayDateString();
				}
				await this.preloadEntry();
			} catch (error) {
				this.error = errorMessage(error);
			} finally {
				this.loading = false;
			}
		},
		async preloadEntry() {
			if (this.formEntryType === "daily") {
				await this.preloadDailyEntry();
				return;
			}
			await this.preloadQuickEntry();
		},
		// Daily entries are one per (day, form), so when this form already has
		// one on the target date the fields open editable with its responses.
		async preloadDailyEntry() {
			try {
				const record: DayRecord = await repository.getDayRecord({
					journalId: this.journalId,
					date: this.entryDate,
				});
				const entry = record.dailyFormEntries.find(
					(candidate) => candidate.formId === this.formConfiguration?.id,
				);
				this.submittedEntry = entry ?? null;
				for (const submission of entry?.submissions ?? []) {
					this.fieldValues[submission.fieldId] = submission.value;
				}
			} catch {
				// No prior submission for this form and date (or it is
				// unreachable): start from a blank form.
			}
		},
		// An edited quick entry opens with the responses and capture time it
		// was stored with, which submitEntry then writes back under its id.
		async preloadQuickEntry() {
			if (!this.isEditingQuick || this.quickEntryId === null) return;
			const record: DayRecord = await repository.getDayRecord({
				journalId: this.journalId,
				date: this.entryDate,
			});
			const entry = record.quickFormEntries.find(
				(candidate) => candidate.id === this.quickEntryId,
			);
			if (!entry) {
				throw new Error(
					`Quick entry ${this.quickEntryId} was not found on ${this.entryDate}.`,
				);
			}
			this.submittedEntry = entry;
			for (const submission of entry.submissions) {
				this.fieldValues[submission.fieldId] = submission.value;
			}
			this.submissionTime = entry.time;
		},
		calendarTodayDate(): string {
			return formatDateKey(new Date());
		},
		// The day the form's entry belongs to right now. Quick entries follow
		// the calendar day; daily entries follow the journal's reset time, so
		// a late-night form can still belong to yesterday or already to
		// tomorrow.
		todayDateString(): string {
			if (this.formEntryType === "daily") {
				return dailyFormDateForJournal(this.journal, new Date());
			}
			return this.calendarTodayDate();
		},
		// The clock's HH:mm, which is the precision the time input edits.
		nowTimeOfDay(): string {
			return formatTimeOfDay().slice(0, 5);
		},
		// Opens the picker on the entry's current moment.
		openMomentPicker() {
			this.draftDate = this.entryDateValue;
			this.draftTime = this.submissionTime.slice(0, 5);
			this.pickerOpen = true;
		},
		// Copies the drafts onto the entry. The checks repeat the inputs'
		// constraints because a typed value can bypass them.
		async applyMoment() {
			const date = this.draftDate;
			if (!DATE_PATTERN.test(date)) {
				toast.error("Choose a date.");
				return;
			}
			if (date > this.todayDateString()) {
				toast.error("Choose today or an earlier date.");
				return;
			}
			let time = this.submissionTime;
			if (this.formEntryType === "quick") {
				if (!TIME_PATTERN.test(this.draftTime)) {
					toast.error("Choose a time.");
					return;
				}
				if (
					date === this.todayDateString() &&
					this.draftTime > this.nowTimeOfDay()
				) {
					toast.error("Choose a time that has already passed.");
					return;
				}
				time = `${this.draftTime}:00`;
			}
			this.pickerOpen = false;
			this.submissionTime = time;
			this.clockLocked = true;
			await this.setEntryDate(date);
		},
		// Returns the entry to the live moment and lets the clock follow it
		// again, which is the way out of a picked past date.
		async jumpToNow() {
			this.pickerOpen = false;
			this.clockLocked = false;
			this.submissionTime = formatTimeOfDay();
			await this.setEntryDate(this.todayDateString());
		},
		// Moves the entry to another day and reads whatever that day already
		// holds, so the answers on screen always belong to the date that will
		// be written.
		async setEntryDate(date: string) {
			if (date === this.entryDateValue) return;
			this.entryDateValue = date;
			this.showHistoricForm = false;
			this.submittedEntry = null;
			this.fieldValues = {};
			if (this.formEntryType !== "daily") return;
			this.switchingDate = true;
			try {
				await this.preloadDailyEntry();
			} finally {
				this.switchingDate = false;
			}
		},
		updateFieldValue(fieldId: string, value: FieldModelValue) {
			this.fieldValues[fieldId] = value;
		},
		toggleHistoricForm() {
			this.showHistoricForm = !this.showHistoricForm;
		},
		// Coerce the live value into what a FieldSubmission persists: booleans
		// and answer lists (selected options, logged medications) stay
		// structured, everything else stringifies (with per-type defaults for
		// fields the user never touched).
		serializeFieldValue(
			field: FormFieldConfiguration,
			raw: FieldModelValue | undefined,
		): string | boolean | string[] {
			if (field.type === FieldType.Boolean) {
				return raw === true || raw === "true";
			}
			if (hasOptions(field)) {
				return Array.isArray(raw) ? raw : [];
			}
			return String(raw ?? "");
		},
		async submitEntry() {
			// A second tap while the save is in flight would re-store the same
			// entries.
			if (this.submitting) return;
			this.submitting = true;
			this.error = null;
			try {
				const dateStr = this.entryDate;
				const form = this.activeFormConfiguration;
				if (!form) throw new Error("The journal form is not loaded.");
				const fields = form.groups.flatMap((group) => group.fields);
				const submissions = fields.map((field) => ({
					id: randomUUID(),
					// The entry snapshot above is the single source of field
					// configuration; the answer only points at its field.
					fieldId: field.id,
					value: this.serializeFieldValue(field, this.fieldValues[field.id]),
				}));
				const formEntry = {
					// Reusing the edited entry's id is what makes the store
					// replace that quick entry instead of appending a copy.
					id:
						this.isEditingQuick && this.quickEntryId
							? this.quickEntryId
							: randomUUID(),
					formId: form.id,
					// Record the layout being edited, so reopening the entry later
					// can show this form again even if the journal configuration
					// moves on.
					formConfiguration: snapshotFormConfiguration(form),
					submissions,
				};
				// A quick entry records when it was captured; the day record
				// supplies the calendar date.
				const record = await repository.storeFormEntry(
					this.formEntryType === "quick"
						? {
								journalId: this.journalId,
								date: dateStr,
								entryType: "quick",
								formEntry: {
									...formEntry,
									time: this.submissionTime,
								},
							}
						: {
								journalId: this.journalId,
								date: dateStr,
								entryType: "daily",
								formEntry,
							},
				);
				toast.success(
					`${this.formEntryType === "daily" ? "Daily" : "Quick"} entry ${
						this.isReplacingEntry ? "updated" : "added"
					}.`,
				);
				// A replaced entry opens on its day, so the saved responses are
				// visible immediately; a new entry still lands on the journal
				// list.
				await this.$router.push(
					this.isReplacingEntry
						? {
								name: "journalEntryDetail",
								params: {
									journalId: this.journalId,
									dayRecordId: record.id,
								},
							}
						: {
								name: "journalEntries",
								params: { journalId: this.journalId },
							},
				);
			} catch (error) {
				this.error = errorMessage(error);
				toast.error(this.error ?? "Could not save the entry.");
				// Only a failed save leaves the form mounted; a successful one
				// navigates away, so the FAB spinner stays up until it unmounts.
				this.submitting = false;
			}
		},
		backToJournal() {
			this.$router.push({
				name: "journalEntries",
				params: { journalId: this.journalId },
			});
		},
	},
});
</script>

<template>
	<PageTransition class="page">
		<template v-if="loading">
			<FadeTransition>
				<LoadingState text="Loading form…" />
			</FadeTransition>
		</template>

		<template v-else-if="error">
			<FadeTransition>
				<ErrorState
					:error="error"
					action-label="Back to journal"
					@action="backToJournal"
				/>
			</FadeTransition>
		</template>

		<template v-else-if="journal && formConfiguration">
			<FadeTransition>
				<!-- pb-24 reserves the band the form FAB occupies (2rem offset plus its
			     4rem height) so the last field can always be scrolled clear of it
			     instead of being permanently covered. -->
				<form @submit.prevent="submitEntry" class="flex flex-col gap-4 pb-24">
					<div class="row-between items-start gap-2">
						<div class="min-w-0">
							<h2 class="heading">{{ formConfiguration.name }}</h2>
							<!-- The subheading doubles as the control for backdating: the
							     day and time it shows are what the save will write. -->
							<button
								type="button"
								class="muted mt-1 flex items-center gap-1.5 text-left underline decoration-dotted underline-offset-4 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
								:aria-label="momentButtonLabel"
								:title="momentButtonLabel"
								@click="openMomentPicker"
							>
								<CalendarClock class="size-3.5 shrink-0" />
								<span class="min-w-0">{{ formSubheading }}</span>
							</button>
						</div>
						<Button
							v-if="canToggleHistoricForm"
							type="button"
							:variant="showHistoricForm ? 'secondary' : 'outline'"
							size="sm"
							class="shrink-0"
							:aria-pressed="showHistoricForm"
							@click="toggleHistoricForm"
						>
							<Clock class="size-4" />
							{{ showHistoricForm ? "Show current form" : "Show original form" }}
						</Button>
					</div>

					<div
						v-for="group in activeFormConfiguration?.groups ?? []"
						:key="group.id"
						class="panel flex flex-col gap-8"
					>
						<p v-if="group.name" class="eyebrow">
							{{ group.name }}
						</p>

						<div
							v-for="field in group.fields"
							:key="field.id"
							class="flex flex-col gap-1.5"
						>
							<div class="flex items-center gap-2">
								<Label :for="field.id">
									{{ field.label }}
								</Label>
								<!-- Marks the field that represents the day on the journal list and
								     tiles, matching the day preview badge in the form configurator. -->
								<span
									v-if="field.summary"
									class="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-accent-foreground"
								>
									Day preview
								</span>
							</div>

							<FormField
								:id="field.id"
								:field="field"
								:model-value="fieldValues[field.id]"
								@update:model-value="updateFieldValue(field.id, $event)"
							/>
						</div>
					</div>
				</form>
			</FadeTransition>

			<Dialog :open="pickerOpen" @update:open="pickerOpen = $event">
				<DialogContent class="sm:max-w-sm">
					<DialogHeader>
						<DialogTitle>{{
							formEntryType === "quick" ? "Entry time" : "Entry date"
						}}</DialogTitle>
						<DialogDescription>
							{{
								formEntryType === "quick"
									? "Pick the day and time this entry happened. Any moment up to now is allowed."
									: "Pick the day this entry belongs to. Today or any earlier day is allowed."
							}}
						</DialogDescription>
					</DialogHeader>

					<div class="flex flex-col gap-4">
						<div class="flex flex-col gap-1.5">
							<Label for="entry-form-date">Date</Label>
							<Input
								id="entry-form-date"
								v-model="draftDate"
								type="date"
								:max="todayDateString()"
								:disabled="isEditingQuick"
							/>
							<p v-if="isEditingQuick" class="text-xs text-muted-foreground">
								A saved quick entry keeps its day. Change the time only.
							</p>
						</div>

						<div v-if="formEntryType === 'quick'" class="flex flex-col gap-1.5">
							<Label for="entry-form-time">Time</Label>
							<Input
								id="entry-form-time"
								v-model="draftTime"
								type="time"
								:max="
									draftDate === todayDateString() ? nowTimeOfDay() : undefined
								"
							/>
						</div>
					</div>

					<DialogFooter class="sm:justify-between">
						<Button type="button" variant="outline-muted" @click="jumpToNow">
							{{ formEntryType === "quick" ? "Use now" : "Use today" }}
						</Button>
						<Button
							type="button"
							:disabled="switchingDate"
							@click="applyMoment"
						>
							{{ formEntryType === "quick" ? "Set time" : "Set date" }}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</template>
		<!-- Anchored to the layout's content container through PageTransition's
		     overlay slot, so the button sits outside the animated section whose
		     transform would otherwise become its containing block and pin it to
		     the short section while it animates. -->
		<template #overlay>
			<FloatingActionButton
				v-if="journal && formConfiguration"
				position="left"
				label="Back to journal"
				@click="backToJournal"
			>
				<X class="size-8" />
			</FloatingActionButton>
			<FloatingActionButton
				v-if="journal && formConfiguration"
				label="Submit entry"
				:disabled="submitting || switchingDate"
				@click="submitEntry"
			>
				<Spinner v-if="submitting" class="size-8" />
				<Save v-else class="size-8" />
			</FloatingActionButton>
		</template>
	</PageTransition>
</template>
