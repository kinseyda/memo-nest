<script lang="ts">
import { defineComponent } from "vue";
import { toast } from "vue-sonner";
import * as repository from "@/lib/repository";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import FormField from "../fields/FormField.vue";
import type {
	DayRecord,
	FormConfiguration,
	JournalConfiguration,
} from "../../../../shared/types";

export default defineComponent({
	name: "JournalFormView",
	components: { Button, Label, FormField },
	props: {
		journalId: { type: String, required: true },
		entryType: { type: String, required: true },
	},
	data() {
		return {
			journal: null as JournalConfiguration | null,
			// Number inputs bind numeric values via v-model, so allow numbers
			// here and stringify when building the FieldValue payload.
			fieldValues: {} as Record<string, string | number>,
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
				this.journal = await repository.getJournalConfig({
					journalId: this.journalId,
				});
				await this.preloadDailyEntry();
			} catch (error) {
				this.error =
					error instanceof Error ? error.message : String(error);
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
				for (const fieldValue of record.dailyFormEntry.fieldValues) {
					this.fieldValues[fieldValue.fieldConfig.id] =
						fieldValue.value;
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
		updateFieldValue(fieldId: string, value: string | number) {
			this.fieldValues[fieldId] = value;
		},
		async submitEntry() {
			this.submitting = true;
			this.error = null;
			try {
				const dateStr = this.todayDateString();
				const fields =
					this.formConfiguration?.groups.flatMap(
						(group) => group.fields,
					) ?? [];
				const fieldValues = fields.map((field) => ({
					id: crypto.randomUUID(),
					// Snapshot the field's current configuration so the
					// stored value stays displayable even if the journal
					// configuration changes later.
					fieldConfig: { ...field },
					value: String(this.fieldValues[field.id] ?? ""),
				}));
				await repository.storeFormEntry({
					journalId: this.journalId,
					date: dateStr,
					entryType: this.formEntryType,
					formEntry: {
						id: crypto.randomUUID(),
						formId: this.formConfiguration?.id ?? "",
						fieldValues,
					},
				});
				toast.success(
					`${this.formEntryType === "daily" ? "Daily" : "Quick"} entry added.`,
				);
				this.$router.push({
					name: "journalEntries",
					params: { journalId: this.journalId },
				});
			} catch (error) {
				this.error =
					error instanceof Error ? error.message : String(error);
				toast.error(this.error ?? "Failed to store entry.");
			} finally {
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
	<section class="page">
		<p v-if="loading" class="muted">Loading form…</p>

		<div v-else-if="error" class="panel--error">
			<p>{{ error }}</p>
			<Button variant="outline" class="self-start" @click="backToJournal">
				Back to journal
			</Button>
		</div>

		<form v-else-if="journal && formConfiguration"
			@submit.prevent="submitEntry"
			class="flex flex-col gap-4">
			<div class="row-between">
				<div>
					<h2 class="heading">{{ journal.name }}</h2>
					<p class="muted mt-1">
						{{ formEntryType === "daily" ? "Daily" : "Quick" }} form
					</p>
				</div>
				<Button variant="outline" type="button" @click="backToJournal">
					Back to journal
				</Button>
			</div>

			<div v-for="group in formConfiguration.groups"
				:key="group.id"
				class="panel">
				<p class="eyebrow">
					{{ group.name }}
				</p>

				<div v-for="field in group.fields"
					:key="field.id"
					class="row-between">
					<Label :for="field.id">
						{{ field.label }}
					</Label>

					<FormField
						:id="field.id"
						:field="field"
						:model-value="fieldValues[field.id] ?? ''"
						@update:model-value="updateFieldValue(field.id, $event)"
					/>
				</div>
			</div>

			<div class="flex justify-end">
				<Button type="submit" :disabled="submitting">
					{{ submitting ? "Submitting…" : "Submit" }}
				</Button>
			</div>
		</form>
	</section>
</template>