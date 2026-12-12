<script lang="ts">
import { defineComponent } from "vue";
import type { PropType } from "vue";
import { X as XIcon } from "@lucide/vue";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fieldScale, setOptions, setScale } from "@/lib/formConfig";
import { answerSet } from "@shared/answerSet";
import { FieldType } from "@shared/types";
import type {
	AnswerSet,
	AnswerSetFieldConfiguration,
	MoodFieldConfiguration,
} from "@shared/types";

// The one Answers block. A mood field and an option-bearing field both answer
// from a configured set, so both are edited here and the header reports which
// set the field carries.
export default defineComponent({
	name: "AnswersEditor",
	components: { Input, Label, XIcon },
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
			// The option being typed; committed to the field on Enter or comma.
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
		meta(): string {
			if (this.answers.kind === "scale") return `1–${this.scale} SCALE`;
			const count = this.options.length;
			return `${count} ${count === 1 ? "OPTION" : "OPTIONS"}`;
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
		// Enter and comma both commit, and a pasted "a, b, c" becomes three
		// chips in one go. Blank input and a duplicate are ignored silently:
		// the draft stays so the user can see what did not take.
		commitOption() {
			// The option branch only renders for the two list types, but the
			// prop still carries the whole answer-set union.
			if (this.field.type === FieldType.Mood) return;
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
			const next = this.options.filter((_, i) => i !== index);
			this.$emit("update:field", setOptions(this.field, next));
		},
	},
});
</script>

<template>
	<div class="flex flex-col gap-2 rounded-lg border border-border/70 bg-muted/60 p-3">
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
			<Label :for="inputId" class="sr-only">Rating scale</Label>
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
