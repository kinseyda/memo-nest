<script lang="ts">
import { defineComponent } from "vue";
import { Minus, Plus, X as XIcon } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import fieldMixin from "./fieldMixin";
import type {
	MedicationDose,
	MedicationFieldConfiguration,
} from "@shared/types";

// A medication log: the logged medications render as removable chips, with an
// Add button at the right of the field. Pressing Add opens the picker: a capsule
// per configured medication, a dose stepper, and a Log dose button that appends
// the chosen dose to the logged list. Each logged medication is stored as one
// readable string ("Ibuprofen 200 mg"), so summaries and read-only rows show the
// list without knowing the field type.
export default defineComponent({
	name: "MedicationField",
	components: { Button, Minus, Plus, XIcon },
	mixins: [fieldMixin],
	props: {
		field: {
			type: Object as () => MedicationFieldConfiguration,
			required: true,
		},
	},
	data() {
		return {
			// True while Add shows the medication buttons and dose stepper.
			open: false,
			// The capsule whose dose is being edited, or null when the picker
			// is closed or has no configured medications.
			picked: null as string | null,
			// The dose the stepper shows while it is being edited; null means
			// the chosen medication's logged dose (or its starting dose).
			pickedDose: null as number | null,
		};
	},
	computed: {
		// The logged medications as a list. Any other value means the field was
		// never answered in this shape, so it reads as empty.
		entries(): string[] {
			const value = this.modelValue;
			return Array.isArray(value)
				? value.filter((entry): entry is string => typeof entry === "string")
				: [];
		},
		medications(): MedicationDose[] {
			return this.field.medications;
		},
		// The configured capsule the stepper edits.
		selected(): MedicationDose | null {
			if (!this.picked) return null;
			return (
				this.medications.find((medication) => medication.name === this.picked) ??
				null
			);
		},
		// The logged entry for the chosen medication, so reopening it shows the
		// dose it was logged at rather than its configured starting dose.
		selectedEntry(): string | null {
			const name = this.selected?.name.trim();
			if (!name) return null;
			return (
				this.entries.find(
					(entry) => this.entryMedication(entry)?.name.trim() === name,
				) ?? null
			);
		},
		// The dose on screen: the draft while the stepper is being nudged, else
		// the logged dose, else the medication's configured starting dose.
		dose(): number {
			if (!this.selected) return 0;
			if (this.pickedDose !== null) return this.pickedDose;
			const loggedDose = this.selectedEntry
				? this.entryDose(this.selectedEntry, this.selected.name.trim())
				: null;
			return loggedDose ?? this.selected.startDose;
		},
		// Every medication carries its own step, so the stepper moves by the
		// amount the chosen capsule was configured with.
		doseStep(): number {
			return this.selected?.doseStep ?? 1;
		},
		unit(): string {
			return this.selected?.unit ?? "";
		},
		doseLabel(): string {
			return `${this.dose} ${this.unit}`.trim();
		},
		// The entry Log dose writes for the chosen medication at its current
		// dose.
		draftEntry(): string {
			if (!this.selected) return "";
			return `${this.selected.name.trim()} ${this.dose} ${this.unit}`
				.replace(/\s+/g, " ")
				.trim();
		},
	},
	methods: {
		// The configured medication a logged entry names. Longest name first,
		// so one medication named like the start of another cannot claim its
		// entry.
		entryMedication(entry: string): MedicationDose | null {
			const match = this.medications
				.map((medication) => medication.name.trim())
				.filter(Boolean)
				.sort((a, b) => b.length - a.length)
				.find((name) => entry === name || entry.startsWith(`${name} `));
			if (!match) return null;
			return (
				this.medications.find(
					(medication) => medication.name.trim() === match,
				) ?? null
			);
		},
		// The dose a logged entry carries, or null when its text has no
		// readable number.
		entryDose(entry: string, name: string): number | null {
			const rest = entry.startsWith(name) ? entry.slice(name.length) : entry;
			const parsed = Number.parseFloat(rest.replace(",", "."));
			return Number.isFinite(parsed) ? Math.max(0, parsed) : null;
		},
		isPicked(name: string): boolean {
			return this.picked === name;
		},
		isLogged(name: string): boolean {
			const target = name.trim();
			return this.entries.some(
				(entry) => this.entryMedication(entry)?.name.trim() === target,
			);
		},
		// Pressing Add toggles the picker. It opens on the first configured
		// medication so the dose stepper shows with the medication buttons;
		// closing discards the draft.
		toggleOpen() {
			if (this.open) {
				this.open = false;
				this.picked = null;
				this.pickedDose = null;
				return;
			}
			this.open = true;
			this.picked = this.medications[0]?.name ?? null;
			this.pickedDose = null;
		},
		pick(name: string) {
			// Each medication starts at its own configured dose: carrying the
			// previous number over would log the new medication at a dose that
			// was set for the old one.
			this.picked = name;
			this.pickedDose = null;
		},
		nudge(direction: 1 | -1) {
			if (!this.selected) return;
			const next = Math.max(0, this.dose + direction * this.doseStep);
			if (next === this.dose) return;
			this.pickedDose = next;
		},
		// Log dose appends the chosen medication at the stepper's dose. A
		// medication already in the log has its entry replaced, so the list
		// names each medication once. The picker closes after logging.
		log() {
			if (!this.selected) return;
			const name = this.selected.name.trim();
			const entry = this.draftEntry;
			const next = [...this.entries];
			const index = next.findIndex(
				(existing) => this.entryMedication(existing)?.name.trim() === name,
			);
			if (index === -1) next.push(entry);
			else next[index] = entry;
			this.$emit("update:modelValue", next);
			this.open = false;
			this.picked = null;
			this.pickedDose = null;
		},
		remove(index: number) {
			const removed = this.entries[index];
			this.$emit(
				"update:modelValue",
				this.entries.filter((_, i) => i !== index),
			);
			// Removing the picked medication's entry returns its stepper to the
			// configured starting dose.
			if (
				removed &&
				this.entryMedication(removed)?.name === this.picked &&
				this.pickedDose !== null
			) {
				this.pickedDose = null;
			}
		},
	},
});
</script>

<template>
	<div v-if="readonly" class="flex w-full flex-wrap items-center gap-1.5">
		<p v-if="entries.length === 0" class="text-sm text-foreground">—</p>
		<span
			v-for="(entry, index) in entries"
			:key="`${entry}-${index}`"
			class="inline-flex items-center gap-2 rounded-full border border-border bg-muted px-3.5 py-1.5 text-sm text-foreground"
		>
			<span
				class="size-2 shrink-0 rounded-full bg-primary"
				aria-hidden="true"
			/>
			<span>{{ entry }}</span>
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
		<!-- The Add button stays at the right of the field. The logged
		     medications sit to its left as chips, each removable so a dose
		     entered by mistake can come back out before the form is saved. -->
		<div class="flex items-start justify-between gap-2">
			<div class="flex min-w-0 flex-1 flex-wrap items-center gap-2">
				<span
					v-for="(entry, index) in entries"
					:key="`${entry}-${index}`"
					class="inline-flex items-center gap-2 rounded-full border border-border bg-muted px-3 py-1.5 text-sm text-foreground"
				>
					<span
						class="size-2 shrink-0 rounded-full bg-primary"
						aria-hidden="true"
					/>
					{{ entry }}
					<button
						type="button"
						class="rounded-full p-0.5 text-muted-foreground transition hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
						:aria-label="`Remove ${entry}`"
						@click="remove(index)"
					>
						<XIcon class="size-3" />
					</button>
				</span>
			</div>
			<Button
				type="button"
				size="sm"
				variant="outline"
				class="shrink-0"
				:aria-expanded="open"
				@click="toggleOpen"
			>
				Add
			</Button>
		</div>

		<!-- The picker and dose stepper show together while Add is open. Add
		     opens on the first configured medication, so the stepper always
		     has a medication to show. -->
		<div
			v-if="open"
			class="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-3"
		>
			<div class="flex flex-wrap items-center gap-2">
				<span class="text-sm text-muted-foreground">Medication</span>
				<button
					v-for="medication in medications"
					:key="medication.name"
					type="button"
					class="inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
					:class="
						isPicked(medication.name)
							? 'border-primary bg-primary font-medium text-primary-foreground'
							: 'border-border bg-card text-foreground hover:bg-accent hover:text-accent-foreground'
					"
					:aria-pressed="isPicked(medication.name)"
					@click="pick(medication.name)"
				>
					<span
						class="size-2 shrink-0 rounded-full"
						:class="
							isPicked(medication.name)
								? 'bg-primary-foreground'
								: isLogged(medication.name)
									? 'bg-primary'
									: 'bg-border'
						"
						aria-hidden="true"
					/>
					{{ medication.name }}
				</button>
			</div>

			<div
				v-if="selected"
				class="flex items-center justify-between gap-2 border-t border-border/70 pt-2"
			>
				<span class="text-sm text-muted-foreground">Dose</span>
				<div class="flex items-center gap-2">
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
					<Button type="button" size="sm" class="shrink-0" @click="log">
						Log dose
					</Button>
				</div>
			</div>
		</div>
	</div>
</template>
