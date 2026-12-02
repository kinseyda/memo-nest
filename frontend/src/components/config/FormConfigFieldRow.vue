<script lang="ts">
import { defineComponent } from "vue";
import type { PropType } from "vue";
import { GripVerticalIcon, Trash2Icon } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import AnswersEditor from "./AnswersEditor.vue";
import { HIDDEN, VISIBLE, MotionLi, staggerTransition } from "@/lib/motion";
import type { Transition } from "@/lib/motion";
import { hasAnswerSet } from "@shared/answerSet";
import { FieldType } from "@shared/types";
import type { FormFieldConfiguration } from "@shared/types";

export default defineComponent({
	name: "FormConfigFieldRow",
	components: {
		AnswersEditor,
		Button,
		Checkbox,
		GripVerticalIcon,
		Input,
		Label,
		MotionLi,
		Select,
		SelectContent,
		SelectItem,
		SelectTrigger,
		SelectValue,
		Trash2Icon,
	},
	props: {
		// The field lives in the form object edited in place (including a type
		// switch); option drafts are kept in optionTexts, keyed by field id, and
		// only folded into the field's answer set on save.
		field: {
			type: Object as PropType<FormFieldConfiguration>,
			required: true,
		},
		optionTexts: {
			type: Object as PropType<Record<string, string>>,
			required: true,
		},
		// The drag and keyboard reordering attributes for this row's grip,
		// supplied by the list it sits in.
		grip: { type: Object as PropType<Record<string, unknown>>, required: true },
	},
	emits: ["remove"],
	data() {
		return {
			FieldType,
			hasAnswerSet,
			fieldTypeOptions: [
				{ value: FieldType.Text, label: "Text" },
				{ value: FieldType.Number, label: "Number" },
				{ value: FieldType.Boolean, label: "Boolean" },
				{ value: FieldType.Multiselect, label: "Multiselect" },
				{ value: FieldType.Mood, label: "Mood" },
				{ value: FieldType.PillBox, label: "Pill box" },
				{ value: FieldType.Markdown, label: "Markdown" },
			],
		};
	},
	computed: {
		hidden() {
			return HIDDEN;
		},
		visible() {
			return VISIBLE;
		},
		// A field added from its group's header rises into place. Rows already
		// in the list keep their keys and so are left alone; the motion seam
		// resolves this to the instant swap while animations are disabled.
		entrance(): Transition | undefined {
			return staggerTransition(0);
		},
		fieldLabel(): string {
			return this.field.name.trim();
		},
		removeLabel(): string {
			return this.fieldLabel
				? `Remove field "${this.fieldLabel}"`
				: "Remove field";
		},
	},
	methods: {
		setFieldType(field: FormFieldConfiguration, value: unknown) {
			// The discriminant arrives from reka-ui as a loose union; coerce it
			// so switching types stays valid for subsequent serialization.
			if (typeof value !== "string") return;
			if (!Object.values(FieldType).includes(value as FieldType)) return;
			field.type = value as FormFieldConfiguration["type"];
		},
		setSummary(
			field: FormFieldConfiguration,
			value: boolean | "indeterminate",
		) {
			field.summary = value === true;
		},
	},
});
</script>

<template>
	<MotionLi
		:initial="hidden"
		:animate="visible"
		:transition="entrance"
		class="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-2 py-4 pr-2 md:flex md:flex-wrap"
	>
		<button v-bind="grip" class="row-span-2 shrink-0">
			<GripVerticalIcon class="size-5" />
		</button>

		<div class="min-w-0 flex-1 basis-40">
			<Label :for="`field-name-${field.id}`" class="sr-only">Field name</Label>
			<Input
				:id="`field-name-${field.id}`"
				v-model="field.name"
				type="text"
				placeholder="Field name"
				class="h-9 w-full"
			/>
		</div>

		<!-- On small screens the actions sit on the row under the name, with the
		     type selector growing so the delete button stays at the far right. -->
		<div class="col-start-2 flex items-center gap-2 md:contents">
			<div class="min-w-0 flex-1 md:flex-none">
				<Label :for="`field-type-${field.id}`" class="sr-only">
					Field type
				</Label>
				<Select
					:model-value="field.type"
					@update:model-value="setFieldType(field, $event)"
				>
					<SelectTrigger :id="`field-type-${field.id}`" class="w-full md:w-32">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem
							v-for="option in fieldTypeOptions"
							:key="option.value"
							:value="option.value"
						>
							{{ option.label }}
						</SelectItem>
					</SelectContent>
				</Select>
			</div>

			<label
				class="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground"
			>
				<Checkbox
					:model-value="field.summary"
					@update:model-value="setSummary(field, $event)"
				/>
				Summary
			</label>

			<Button
				variant="ghost"
				size="icon-sm"
				class="shrink-0 text-muted-foreground hover:text-destructive"
				:aria-label="removeLabel"
				@click="$emit('remove')"
			>
				<Trash2Icon />
			</Button>
		</div>

		<AnswersEditor
			v-if="hasAnswerSet(field)"
			:field="field"
			:option-texts="optionTexts"
		/>
	</MotionLi>
</template>
