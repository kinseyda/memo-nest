<script lang="ts">
import { defineComponent } from "vue";
import type { PropType } from "vue";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fieldScale } from "@/lib/formConfig";
import { answerSet } from "@shared/answerSet";
import { FieldType } from "@shared/types";
import type {
	AnswerSet,
	AnswerSetFieldConfiguration,
} from "@shared/types";

export default defineComponent({
	name: "AnswersEditor",
	components: { Input, Label },
	props: {
		// Only the field types that answer from a configured set reach this
		// control; the row filters the rest out.
		field: {
			type: Object as PropType<AnswerSetFieldConfiguration>,
			required: true,
		},
		// Option lists are edited as comma/newline separated text and parsed
		// into the field's answer set when the form is saved.
		optionTexts: {
			type: Object as PropType<Record<string, string>>,
			required: true,
		},
	},
	computed: {
		answers(): AnswerSet {
			return answerSet(this.field);
		},
		showsOptions(): boolean {
			return this.answers.kind === "options";
		},
		// The scale the input carries: the draft's own, never below a range the
		// hint can read.
		scale(): number {
			return fieldScale(this.field);
		},
		inputId(): string {
			return `field-answers-${this.field.id}`;
		},
	},
	methods: {
		setScale(value: string | number | undefined) {
			const field = this.field;
			if (field.type !== FieldType.Mood) return;
			const scale = Number(value);
			// A cleared input reads as zero; keep the last usable scale rather
			// than leaving the field with a range it cannot render.
			if (!Number.isInteger(scale) || scale < 1) return;
			field.max = scale;
		},
	},
});
</script>

<template>
	<!-- The row's second line: one block for every field type that answers from
	     a configured set, so an option list and a rating scale read as the same
	     control. The grid placement comes from FormConfigFieldRow, which this
	     block is a direct child of. -->
	<div
		v-if="showsOptions || answers.kind === 'scale'"
		class="col-span-2 ml-10 flex w-[calc(100%_-_2.5rem)] items-center gap-2 rounded-md bg-muted p-2"
	>
		<Label
			:for="inputId"
			class="w-14 shrink-0 text-xs font-normal text-muted-foreground"
		>
			Answers
		</Label>
		<Input
			v-if="showsOptions"
			:id="inputId"
			v-model="optionTexts[field.id]"
			type="text"
			placeholder="Comma-separated"
			class="h-9 w-full"
		/>
		<template v-else>
			<Input
				:id="inputId"
				:model-value="scale"
				type="number"
				min="2"
				class="h-9 w-24"
				@update:model-value="setScale"
			/>
			<span class="shrink-0 text-xs text-muted-foreground">1–{{ scale }}</span>
		</template>
	</div>
</template>
