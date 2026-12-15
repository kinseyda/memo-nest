<script lang="ts">
import { defineComponent } from "vue";
import type { PropType } from "vue";
import { X as XIcon } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	addMedication,
	fieldScale,
	removeMedication,
	setMedicationDose,
	setOptions,
	setScale,
} from "@/lib/formConfig";
import { answerSet } from "@shared/answerSet";
import { FieldType } from "@shared/types";
import type {
	AnswerSet,
	AnswerSetFieldConfiguration,
	MedicationFieldConfiguration,
	MoodFieldConfiguration,
} from "@shared/types";

// The one Answers block. A mood field and an option-bearing field both answer
// from a configured set, so both are edited here and the header reports which
// set the field carries.
export default defineComponent({
	name: "AnswersEditor",
	components: { Button, Input, Label, XIcon },
	props: {
		// Only the field types that answer from a configured set reach this
		// control; the inspector filters the rest out.
		field: {
			type: Object as PropType<AnswerSetFieldConfiguration>,
			required: true,
		},
		// The desktop panel and the mobile screen can both hold a copy of this
		// editor, so the input id is scoped to keep the two copies distinct.
		idSuffix: { type: String, default: "panel" },
	},
	emits: {
		"update:field": (_field: AnswerSetFieldConfiguration) => true,
	},
	data() {
		return {
			// The option or medication being typed; committed on Add, Enter or
			// comma.
			optionDraft: "",
		};
	},
	computed: {
		answers(): AnswerSet {
			return answerSet(this.field);
		},
		scale(): number {
			return fieldScale(this.field);
		},
		steps(): number[] {
			return Array.from({ length: this.scale }, (_, index) => index + 1);
		},
		options(): string[] {
			return this.answers.kind === "options"
				? (this.answers.options ?? [])
				: [];
		},
		// A medication field carries a dose and a unit per medication, so it
		// gets its own list of rows rather than the plain chips of the option
		// types.
		medicationField(): MedicationFieldConfiguration | null {
			return this.field.type === FieldType.Medication ? this.field : null;
		},
		meta(): string {
			if (this.answers.kind === "scale") return `1–${this.scale} SCALE`;
			const count = this.options.length;
			const noun =
				this.field.type === FieldType.Medication
					? count === 1
						? "MEDICATION"
						: "MEDICATIONS"
					: count === 1
						? "OPTION"
						: "OPTIONS";
			return `${count} ${noun}`;
		},
		canAdd(): boolean {
			return this.optionDraft.trim().length > 0;
		},
		inputId(): string {
			return `answers-input-${this.field.id}-${this.idSuffix}`;
		},
	},
	methods: {
		// The count input carries the scale; a cleared or non-integer value
		// leaves the field's current scale alone rather than clearing it.
		applyScale(value: string | number | undefined) {
			const scale = Number(value);
			if (!Number.isInteger(scale) || scale < 2) return;
			if (this.field.type !== FieldType.Mood) return;
			this.$emit(
				"update:field",
				setScale(this.field as MoodFieldConfiguration, scale),
			);
		},
		// One commit path for Add, Enter and comma. A medication takes one name
		// per press, since every row also has a dose and a unit to fill in; the
		// option types still take a pasted "a, b, c" as three chips.
		commitOption() {
			if (this.field.type === FieldType.Mood) return;
			if (this.field.type === FieldType.Medication) {
				const next = addMedication(this.field, this.optionDraft);
				// A blank or repeated name leaves the list alone; the draft
				// stays so the user can see what did not take.
				if (next.medications.length === this.field.medications.length) {
					return;
				}
				this.$emit("update:field", next);
				this.optionDraft = "";
				return;
			}
			const parts = this.optionDraft
				.split(",")
				.map((part) => part.trim())
				.filter(Boolean);
			if (parts.length === 0) return;
			const existing = new Set(
				this.options.map((option) => option.toLowerCase()),
			);
			const additions = parts.filter((part) => {
				const key = part.toLowerCase();
				if (existing.has(key)) return false;
				existing.add(key);
				return true;
			});
			if (additions.length === 0) return;
			this.$emit(
				"update:field",
				setOptions(this.field, [...this.options, ...additions]),
			);
			this.optionDraft = "";
		},
		onOptionKeydown(event: KeyboardEvent) {
			if (event.key !== "Enter" && event.key !== ",") return;
			event.preventDefault();
			this.commitOption();
		},
		removeOption(index: number) {
			if (this.field.type === FieldType.Mood) return;
			if (this.field.type === FieldType.Medication) return;
			const next = this.options.filter((_, i) => i !== index);
			this.$emit("update:field", setOptions(this.field, next));
		},
		removeMedicationAt(index: number) {
			if (this.field.type !== FieldType.Medication) return;
			this.$emit("update:field", removeMedication(this.field, index));
		},
		// Each row keeps its own doses and unit; every writer refuses the other
		// types rather than widening the stored field.
		applyStartDose(index: number, value: string | number | undefined) {
			if (this.field.type !== FieldType.Medication) return;
			this.$emit(
				"update:field",
				setMedicationDose(this.field, index, { startDose: Number(value) }),
			);
		},
		applyDoseStep(index: number, value: string | number | undefined) {
			if (this.field.type !== FieldType.Medication) return;
			this.$emit(
				"update:field",
				setMedicationDose(this.field, index, { doseStep: Number(value) }),
			);
		},
		applyUnit(index: number, value: string | number | undefined) {
			if (this.field.type !== FieldType.Medication) return;
			this.$emit(
				"update:field",
				setMedicationDose(this.field, index, {
					unit: String(value ?? ""),
				}),
			);
		},
		startDoseId(index: number): string {
			return `answers-start-${this.field.id}-${index}-${this.idSuffix}`;
		},
		doseStepId(index: number): string {
			return `answers-step-${this.field.id}-${index}-${this.idSuffix}`;
		},
		unitId(index: number): string {
			return `answers-unit-${this.field.id}-${index}-${this.idSuffix}`;
		},
	},
});
</script>

<template>
	<div
		class="flex flex-col gap-2 rounded-lg border border-border/70 bg-muted/60 p-3"
	>
		<div class="flex items-center gap-2">
			<span class="eyebrow">Answers</span>
			<span
				class="ml-auto text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
			>
				{{ meta }}
			</span>
		</div>

		<template v-if="answers.kind === 'scale'">
			<div class="flex flex-wrap gap-1.5">
				<span
					v-for="step in steps"
					:key="step"
					class="rounded-full border border-border bg-background px-2.5 py-1 text-xs text-muted-foreground"
				>
					{{ step }}
				</span>
			</div>
			<Label :for="inputId" class="text-[11px] text-muted-foreground">
				Highest rating
			</Label>
			<Input
				:id="inputId"
				:model-value="scale"
				type="number"
				min="2"
				step="1"
				inputmode="numeric"
				class="h-9"
				@update:model-value="applyScale"
			/>
		</template>

		<!-- A medication row shows the dose each capsule logs, because two
		     medications rarely share one: the starting dose, the step and the
		     unit all belong to the row, and each is editable there. -->
		<template v-else-if="medicationField">
			<div
				v-if="medicationField.medications.length"
				class="flex flex-col gap-1.5"
			>
				<div
					v-for="(medication, index) in medicationField.medications"
					:key="`${medication.name}-${index}`"
					class="flex flex-col gap-2 rounded-lg border border-border bg-background p-2.5"
				>
					<div class="flex items-center gap-1.5">
						<span
							class="size-2 shrink-0 rounded-full bg-primary"
							aria-hidden="true"
						/>
						<span
							class="min-w-0 flex-1 truncate text-xs font-medium text-foreground"
						>
							{{ medication.name }}
						</span>
						<button
							type="button"
							class="shrink-0 rounded-full p-0.5 text-muted-foreground transition hover:bg-accent hover:text-foreground"
							:aria-label="`Remove ${medication.name}`"
							@click="removeMedicationAt(index)"
						>
							<XIcon class="size-3" />
						</button>
					</div>
					<!-- Two rows rather than three cramped columns: the number
					     inputs keep a readable width and the unit sits under
					     them, so none of the three overlaps its neighbour. -->
					<div class="grid grid-cols-2 gap-2">
						<div class="flex min-w-0 flex-col gap-1">
							<Label
								:for="startDoseId(index)"
								class="text-[11px] text-muted-foreground"
							>
								Starts at
							</Label>
							<Input
								:id="startDoseId(index)"
								:model-value="medication.startDose"
								type="number"
								min="0"
								step="1"
								inputmode="numeric"
								class="h-8 w-full min-w-0"
								@update:model-value="(value) => applyStartDose(index, value)"
							/>
						</div>
						<div class="flex min-w-0 flex-col gap-1">
							<Label
								:for="doseStepId(index)"
								class="text-[11px] text-muted-foreground"
							>
								Step
							</Label>
							<Input
								:id="doseStepId(index)"
								:model-value="medication.doseStep"
								type="number"
								min="1"
								step="1"
								inputmode="numeric"
								class="h-8 w-full min-w-0"
								@update:model-value="(value) => applyDoseStep(index, value)"
							/>
						</div>
					</div>
					<div class="flex min-w-0 flex-col gap-1">
						<Label
							:for="unitId(index)"
							class="text-[11px] text-muted-foreground"
						>
							Unit
						</Label>
						<Input
							:id="unitId(index)"
							:model-value="medication.unit"
							type="text"
							maxlength="8"
							placeholder="mg"
							autocomplete="off"
							class="h-8 w-full min-w-0"
							@update:model-value="(value) => applyUnit(index, value)"
						/>
					</div>
				</div>
			</div>
			<p v-else class="text-xs text-muted-foreground">No medications yet.</p>

			<Label :for="inputId" class="sr-only">Add a medication</Label>
			<div class="flex items-center gap-1.5">
				<Input
					:id="inputId"
					v-model="optionDraft"
					type="text"
					placeholder="Add a medication"
					autocomplete="off"
					class="h-9 min-w-0 flex-1"
					@keydown="onOptionKeydown"
				/>
				<Button
					size="sm"
					class="h-9 shrink-0"
					:disabled="!canAdd"
					@click="commitOption"
				>
					Add
				</Button>
			</div>
		</template>

		<template v-else>
			<div v-if="options.length" class="flex flex-wrap gap-1.5">
				<span
					v-for="(option, index) in options"
					:key="`${option}-${index}`"
					class="inline-flex items-center gap-1 rounded-full border border-border bg-background py-1 pl-2.5 pr-1 text-xs"
				>
					{{ option }}
					<button
						type="button"
						class="rounded-full p-0.5 text-muted-foreground transition hover:bg-accent hover:text-foreground"
						:aria-label="`Remove option ${option}`"
						@click="removeOption(index)"
					>
						<XIcon class="size-3" />
					</button>
				</span>
			</div>
			<p v-else class="text-xs text-muted-foreground">No options yet.</p>
			<Label :for="inputId" class="sr-only">Add an option</Label>
			<Input
				:id="inputId"
				v-model="optionDraft"
				type="text"
				placeholder="Add an option"
				autocomplete="off"
				class="h-9"
				@keydown="onOptionKeydown"
			/>
		</template>
	</div>
</template>
