<script lang="ts">
import { defineComponent } from "vue";
import { Minus, Plus } from "@lucide/vue";
import fieldMixin from "./fieldMixin";
import type {
	MedicationDose,
	MedicationFieldConfiguration,
} from "@shared/types";

// A medication log: one capsule per medication and a stepper for the dose. The
// answer is written as one readable string ("Ibuprofen 200 mg"), so summaries
// and read-only rows show it without knowing the field type.
export default defineComponent({
	name: "MedicationField",
	components: { Minus, Plus },
	mixins: [fieldMixin],
	props: {
		field: {
			type: Object as () => MedicationFieldConfiguration,
			required: true,
		},
	},
	computed: {
		// The stored answer as text; a list or a boolean means the field was
		// never answered in this shape, so it reads as empty.
		answered(): string {
			return typeof this.modelValue === "string" ? this.modelValue.trim() : "";
		},
		medications(): MedicationDose[] {
			return this.field.medications;
		},
		// The capsule the answer names. Longest name first, so one medication
		// named like the start of another cannot claim its answer.
		current(): string | null {
			if (!this.answered) return null;
			const match = this.medications
				.map((medication) => medication.name.trim())
				.filter(Boolean)
				.sort((a, b) => b.length - a.length)
				.find(
					(name) =>
						this.answered === name || this.answered.startsWith(`${name} `),
				);
			return match ?? null;
		},
		// The configured capsule behind the answer, which supplies this
		// medication's own starting dose, step and unit.
		selected(): MedicationDose | null {
			const name = this.current;
			if (!name) return null;
			return (
				this.medications.find((medication) => medication.name === name) ?? null
			);
		},
		// The dose on screen: the number the answer carries, or the chosen
		// medication's starting dose while that number is not readable.
		dose(): number {
			const rest = this.current
				? this.answered.slice(this.current.length)
				: this.answered;
			const parsed = Number.parseFloat(rest.replace(",", "."));
			if (Number.isFinite(parsed)) return Math.max(0, parsed);
			return this.selected?.startDose ?? this.medications[0]?.startDose ?? 0;
		},
		// Every medication carries its own step, so the stepper moves by the
		// amount the chosen capsule was configured with.
		doseStep(): number {
			return this.selected?.doseStep ?? this.medications[0]?.doseStep ?? 1;
		},
		unit(): string {
			return this.selected?.unit ?? this.medications[0]?.unit ?? "";
		},
		doseLabel(): string {
			return `${this.dose} ${this.unit}`.trim();
		},
		// A read-only row names the whole answer, including one that no longer
		// matches a configured medication.
		displayName(): string {
			return this.current ?? this.answered;
		},
	},
	methods: {
		isSelected(option: string): boolean {
			return this.current === option;
		},
		// Every change rewrites the whole answer, so the stored value always
		// reads as one line.
		write(medication: string, dose: number) {
			const target = this.medications.find(
				(entry) => entry.name === medication,
			);
			const unit = target?.unit ?? this.unit;
			const text = `${medication} ${dose} ${unit}`.replace(/\s+/g, " ").trim();
			this.$emit("update:modelValue", text);
		},
		select(option: string) {
			// Tapping the chosen capsule clears the answer, like the mood
			// field's toggle.
			if (this.isSelected(option)) {
				this.$emit("update:modelValue", "");
				return;
			}
			// Each medication starts at its own configured dose: carrying the
			// previous number over would log the new medication at a dose that
			// was set for the old one.
			const target = this.medications.find(
				(medication) => medication.name === option,
			);
			this.write(option, target?.startDose ?? 0);
		},
		nudge(direction: 1 | -1) {
			if (!this.current) return;
			const next = Math.max(0, this.dose + direction * this.doseStep);
			if (next === this.dose) return;
			this.write(this.current, next);
		},
	},
});
</script>

<template>
	<div v-if="readonly" class="flex w-full items-center">
		<p v-if="!answered" class="text-sm text-foreground">—</p>
		<span
			v-else
			class="inline-flex items-center gap-2 rounded-full border border-border bg-muted px-3.5 py-1.5 text-sm text-foreground"
		>
			<span
				class="size-2 shrink-0 rounded-full bg-primary"
				aria-hidden="true"
			/>
			<span>{{ displayName }}</span>
			<span v-if="current" class="font-semibold tabular-nums">
				{{ doseLabel }}
			</span>
		</span>
	</div>
	<!-- The field label points `for` at this element, which is a div rather than
	     a labelable control, so the group is named explicitly instead. -->
	<div
		v-else
		:id="id"
		role="group"
		:aria-label="field.label"
		class="flex w-full flex-col gap-3"
	>
		<div class="flex flex-wrap items-center gap-2">
			<button
				v-for="medication in medications"
				:key="medication.name"
				type="button"
				class="inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
				:class="
					isSelected(medication.name)
						? 'border-primary bg-primary font-medium text-primary-foreground'
						: 'border-border bg-card text-foreground hover:bg-accent hover:text-accent-foreground'
				"
				:aria-pressed="isSelected(medication.name)"
				@click="select(medication.name)"
			>
				<span
					class="size-2 shrink-0 rounded-full"
					:class="
						isSelected(medication.name) ? 'bg-primary-foreground' : 'bg-border'
					"
					aria-hidden="true"
				/>
				{{ medication.name }}
			</button>
		</div>

		<!-- The dose row appears only once a medication is picked: a stepper with
		     nothing to attach its number to would read as a broken control. -->
		<div
			v-if="current"
			class="flex items-center justify-between gap-2 border-t border-border/70 pt-2"
		>
			<span class="text-sm text-muted-foreground">Dose</span>
			<div
				class="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-1"
			>
				<button
					type="button"
					class="flex size-10 items-center justify-center rounded-full text-foreground transition hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
					:disabled="dose <= 0"
					:aria-label="`Decrease dose by ${doseStep} ${unit}`"
					@click="nudge(-1)"
				>
					<Minus class="size-4" />
				</button>
				<span
					class="min-w-16 text-center text-sm font-semibold tabular-nums"
					aria-live="polite"
				>
					{{ doseLabel }}
				</span>
				<button
					type="button"
					class="flex size-10 items-center justify-center rounded-full text-foreground transition hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
					:aria-label="`Increase dose by ${doseStep} ${unit}`"
					@click="nudge(1)"
				>
					<Plus class="size-4" />
				</button>
			</div>
		</div>
	</div>
</template>
