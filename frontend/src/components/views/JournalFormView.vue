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
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Clock, Save, X } from "@lucide/vue";
import FormField from "../fields/FormField.vue";
import type { FieldModelValue } from "../fields";
import FloatingActionButton from "@/components/FloatingActionButton.vue";
import LoadingState from "@/components/LoadingState.vue";
import ErrorState from "@/components/ErrorState.vue";
import PageTransition from "@/components/PageTransition.vue";
import FadeTransition from "@/components/FadeTransition.vue";
import { FieldType } from "@shared/types";
import { findJournalForm, formsFor } from "@shared/forms";
import { formatTimeOfDay } from "@shared/time";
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

export default defineComponent({
	name: "JournalFormView",
	components: {
		Button,
		Label,
		Spinner,
		FormField,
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
		// new entry, which belongs to today.
		date: { type: String, default: "" },
	},
	data() {
		return {
			journal: null as JournalConfiguration | null,
			// Live form state keyed by field id: text binds as text, numbers
			// bind natively, booleans as booleans, multiselects and pill boxes
			// as option lists.
			fieldValues: {} as Record<string, FieldModelValue>,
			// The clock the quick form will stamp onto its entry. Ticking it
			// keeps the heading honest while the user fills the form, and the
			// same value is what submitEntry stores.
			submissionTime: formatTimeOfDay(),
			timeTimer: null as ReturnType<typeof setInterval> | null,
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
		formVersionLabel(): string {
			return this.showHistoricForm ? "Original" : "Current";
		},
		// The fields on screen: the captured form while its history is shown,
		// otherwise the live journal configuration.
		activeFormConfiguration(): FormConfiguration | null {
			return this.showHistoricForm && this.historicFormConfiguration
				? this.historicFormConfiguration
				: this.formConfiguration;
		},
		// A date parameter means the daily form was opened from an existing
		// entry. A quick entry is only editable through its explicit query id,
		// so an untouched "add quick entry" visit stays a new write.
		isEditingDaily(): boolean {
			return this.formEntryType === "daily" && DATE_PATTERN.test(this.date);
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
		isEditing(): boolean {
			return this.isEditingDaily || this.isEditingQuick;
		},
		entryDate(): string {
			return this.isEditing ? this.date : this.todayDateString();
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
			// at; only a new entry follows the clock.
			if (!this.isEditingQuick) {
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
								: "Open this form from the journal.";
					return;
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
		todayDateString(): string {
			const today = new Date();
			const yyyy = today.getFullYear();
			const mm = String(today.getMonth() + 1).padStart(2, "0");
			const dd = String(today.getDate()).padStart(2, "0");
			return `${yyyy}-${mm}-${dd}`;
		},
		updateFieldValue(fieldId: string, value: FieldModelValue) {
			this.fieldValues[fieldId] = value;
		},
		toggleHistoricForm() {
			this.showHistoricForm = !this.showHistoricForm;
		},
		// Coerce the live value into what a FieldSubmission persists: booleans
		// and selected option lists stay structured, everything else
		// stringifies (with per-type defaults for fields the user never
		// touched).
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
					id: crypto.randomUUID(),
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
							: crypto.randomUUID(),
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
						this.isEditing ? "updated" : "added"
					}.`,
				);
				// An edit returns to the entry that was open, so the saved
				// responses are visible immediately; a new entry still lands on
				// the journal list.
				await this.$router.push(
					this.isEditing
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
				toast.error(this.error ?? "Failed to store entry.");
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
							<p class="muted mt-1">{{ formSubheading }}</p>
						</div>
						<div
							v-if="canToggleHistoricForm"
							class="flex shrink-0 items-center gap-2"
						>
							<span class="eyebrow">{{ formVersionLabel }}</span>
							<Button
								type="button"
								:variant="showHistoricForm ? 'secondary' : 'outline'"
								size="icon"
								:aria-pressed="showHistoricForm"
								:aria-label="
									showHistoricForm
										? 'Show current form'
										: 'Show form as submitted'
								"
								:title="
									showHistoricForm
										? 'Show current form'
										: 'Show form as submitted'
								"
								@click="toggleHistoricForm"
							>
								<Clock class="size-4" />
							</Button>
						</div>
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
							<Label :for="field.id">
								{{ field.label }}
							</Label>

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
				:disabled="submitting"
				@click="submitEntry"
			>
				<Spinner v-if="submitting" class="size-8" />
				<Save v-else class="size-8" />
			</FloatingActionButton>
		</template>
	</PageTransition>
</template>
