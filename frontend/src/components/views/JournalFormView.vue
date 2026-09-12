<script lang="ts">
import { defineComponent } from "vue";
import { toast } from "vue-sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { FieldType } from "../../../../shared/types";
import type {
	FormConfiguration,
	FormFieldConfiguration,
	JournalConfiguration,
} from "../../../../shared/types";

export default defineComponent({
	name: "JournalFormView",
	components: { Button },
	props: {
		journalId: { type: String, required: true },
		entryType: { type: String, required: true },
	},
	data() {
		return {
			FieldType,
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
			try {
				this.journal = await trpc.getJournalConfig.query({
					journalId: this.journalId,
				});
			} catch (error) {
				this.error =
					error instanceof Error ? error.message : String(error);
			} finally {
				this.loading = false;
			}
		},
		isChecked(fieldId: string): boolean {
			return this.fieldValues[fieldId] === "true";
		},
		setBoolean(fieldId: string, event: Event) {
			this.fieldValues[fieldId] = (event.target as HTMLInputElement).checked
				? "true"
				: "false";
		},
		async submitEntry() {
			this.submitting = true;
			this.error = null;
			try {
				const today = new Date();
				const yyyy = today.getFullYear();
				const mm = String(today.getMonth() + 1).padStart(2, "0");
				const dd = String(today.getDate()).padStart(2, "0");
				const dateStr = `${yyyy}-${mm}-${dd}`;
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
				await trpc.storeFormEntry.mutate({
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
		getMultiselectOptions(field: FormFieldConfiguration): string[] {
			return field.type === FieldType.Multiselect ? field.options : [];
		},
	},
});
</script>

<template>
	<section class="mx-auto flex w-full max-w-3xl flex-col gap-6">
		<p v-if="loading" class="text-sm text-slate-400">Loading form…</p>

		<div v-else-if="error"
			class="flex flex-col gap-4 rounded-xl border border-rose-800/60 bg-rose-950/30 p-5">
			<p class="text-sm text-rose-300">{{ error }}</p>
			<Button variant="outline" class="self-start" @click="backToJournal">
				Back to journal
			</Button>
		</div>

		<form v-else-if="journal && formConfiguration"
			@submit.prevent="submitEntry"
			class="flex flex-col gap-4">
			<div class="flex items-center justify-between">
				<div>
					<h2 class="font-semibold text-slate-100">{{ journal.name }}</h2>
					<p class="mt-1 text-sm text-slate-400">
						{{ formEntryType === "daily" ? "Daily" : "Quick" }} form
					</p>
				</div>
				<Button variant="outline" type="button" @click="backToJournal">
					Back to journal
				</Button>
			</div>

			<div v-for="group in formConfiguration.groups"
				:key="group.id"
				class="flex flex-col gap-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
				<p class="text-xs font-semibold uppercase tracking-wider text-slate-500">
					{{ group.name }}
				</p>

				<div v-for="field in group.fields"
					:key="field.id"
					class="flex items-center justify-between gap-4">
					<label :for="field.id" class="text-sm font-medium text-slate-200">
						{{ field.label }}
					</label>

					<input
						v-if="field.type === FieldType.Text"
						:id="field.id"
						v-model="fieldValues[field.id]"
						type="text"
						class="w-52 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
					/>
					<input
						v-else-if="field.type === FieldType.Number"
						:id="field.id"
						v-model="fieldValues[field.id]"
						type="number"
						class="w-52 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
					/>
					<input
						v-else-if="field.type === FieldType.Boolean"
						:id="field.id"
						type="checkbox"
						:checked="isChecked(field.id)"
						@change="setBoolean(field.id, $event)"
						class="h-4 w-4 rounded border-slate-700 bg-slate-950 text-indigo-600 focus:ring-2 focus:ring-indigo-300"
					/>
					<select
						v-else-if="field.type === FieldType.Multiselect"
						:id="field.id"
						v-model="fieldValues[field.id]"
						class="w-52 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
					>
						<option
							v-for="opt in getMultiselectOptions(field)"
							:key="opt"
							:value="opt"
						>
							{{ opt }}
						</option>
					</select>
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