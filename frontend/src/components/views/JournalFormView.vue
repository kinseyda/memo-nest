<script lang="ts">
import { defineComponent } from "vue";
import { toast } from "vue-sonner";
import { errorMessage } from "@/lib/errors";
import * as repository from "@/lib/repository";
import { hasOptions } from "@/lib/formConfig";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Save, X } from "@lucide/vue";
import FormField from "../fields/FormField.vue";
import type { FieldModelValue } from "../fields";
import FloatingActionButton from "@/components/FloatingActionButton.vue";
import LoadingState from "@/components/LoadingState.vue";
import ErrorState from "@/components/ErrorState.vue";
import PageTransition from "@/components/PageTransition.vue";
import FadeTransition from "@/components/FadeTransition.vue";
import { FieldType } from "@shared/types";
import type {
	DayRecord,
	FormFieldConfiguration,
	FormConfiguration,
	JournalConfiguration,
} from "@shared/types";

export default defineComponent({
	name: "JournalFormView",
	components: {
		Button,
		Label,
		Spinner,
		FormField,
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
	},
	data() {
		return {
			journal: null as JournalConfiguration | null,
			// Live form state keyed by field id: text binds as text, numbers
			// bind natively, booleans as booleans, multiselects and pill boxes
			// as option lists.
			fieldValues: {} as Record<string, FieldModelValue>,
			loading: false,
			submitting: false,
			error: null as string | null,
		};
	},
	computed: {
		formConfiguration(): FormConfiguration | null {
			if (!this.journal) return null;
			return this.entryType === "daily"
				? this.journal.dailyFormConfiguration
				: this.journal.quickFormConfiguration;
		},
		formEntryType(): "daily" | "quick" {
			return this.entryType === "daily" ? "daily" : "quick";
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
	methods: {
		async loadJournal() {
			this.loading = true;
			this.journal = null;
			this.error = null;
			this.fieldValues = {};
			try {
				// The config and today's existing daily entry are independent
				// reads, so they are issued together and batched into one
				// round-trip rather than one after the other.
				const [journal] = await Promise.all([
					repository.getJournalConfig({ journalId: this.journalId }),
					this.preloadDailyEntry(),
				]);
				this.journal = journal;
			} catch (error) {
				this.error = errorMessage(error);
			} finally {
				this.loading = false;
			}
		},
		// The daily form is a single entry per day, so when one is already
		// recorded the fields open editable with its saved responses.
		async preloadDailyEntry() {
			if (this.entryType !== "daily") return;
			try {
				const record: DayRecord = await repository.getDayRecord({
					journalId: this.journalId,
					date: this.todayDateString(),
				});
				for (const submission of record.dailyFormEntry?.submissions ?? []) {
					this.fieldValues[submission.fieldConfig.id] = submission.value;
				}
			} catch {
				// No prior submission for today (or it is unreachable):
				// start from a blank form.
			}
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
				const dateStr = this.todayDateString();
				const fields =
					this.formConfiguration?.groups.flatMap((group) => group.fields) ?? [];
				const submissions = fields.map((field) => ({
					id: crypto.randomUUID(),
					// Snapshot the field's current configuration so the
					// stored value stays displayable even if the journal
					// configuration changes later.
					fieldConfig: { ...field },
					value: this.serializeFieldValue(field, this.fieldValues[field.id]),
				}));
				await repository.storeFormEntry({
					journalId: this.journalId,
					date: dateStr,
					entryType: this.formEntryType,
					formEntry: {
						id: crypto.randomUUID(),
						formId: this.formConfiguration?.id ?? "",
						submissions,
					},
				});
				toast.success(
					`${this.formEntryType === "daily" ? "Daily" : "Quick"} entry added.`,
				);
				await this.$router.push({
					name: "journalEntries",
					params: { journalId: this.journalId },
				});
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
			<form
				@submit.prevent="submitEntry"
				class="flex flex-col gap-4 pb-24"
			>
			<div>
				<h2 class="heading">{{ journal.name }}</h2>
				<p class="muted mt-1">
					{{ formEntryType === "daily" ? "Daily" : "Quick" }} form
				</p>
			</div>

			<div
				v-for="group in formConfiguration.groups"
				:key="group.id"
				class="panel flex flex-col gap-8"
			>
				<p class="eyebrow">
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
