<script lang="ts">
import { defineAsyncComponent, defineComponent } from "vue";
import { FieldType } from "@shared/types";
import type { FormFieldConfiguration } from "@shared/types";
import TextField from "./TextField.vue";
import NumberField from "./NumberField.vue";
import BooleanField from "./BooleanField.vue";
import MultiselectField from "./MultiselectField.vue";
import MoodField from "./MoodField.vue";
import PillBoxField from "./PillBoxField.vue";
import MedicationField from "./MedicationField.vue";
import WeatherField from "./WeatherField.vue";
import type { FieldModelValue } from "./types";

// Loaded on demand: the markdown renderer and sanitizer are a sizeable chunk
// that only journals with a markdown field need, and FormField is on screen for
// every form and entry view.
const MarkdownField = defineAsyncComponent(() => import("./MarkdownField.vue"));

// Renders the per-type field component that matches a field's configuration.
// Each type owns its control in both editable and read-only renderings, so new
// field types only need a component plus a branch here.
export default defineComponent({
	name: "FormField",
	components: {
		TextField,
		NumberField,
		BooleanField,
		MultiselectField,
		MoodField,
		PillBoxField,
		MedicationField,
		MarkdownField,
		WeatherField,
	},
	props: {
		id: { type: String, default: undefined },
		field: {
			type: Object as () => FormFieldConfiguration,
			required: true,
		},
		modelValue: {
			type: [
				String,
				Number,
				Boolean,
				Array,
			] as unknown as () => FieldModelValue,
			default: "",
		},
		readonly: { type: Boolean, default: false },
	},
	emits: {
		"update:modelValue": (_value: FieldModelValue) => true,
	},
	data() {
		return { FieldType };
	},
});
</script>

<template>
	<TextField
		v-if="field.type === FieldType.Text"
		:id="id"
		:field="field"
		:model-value="modelValue"
		:readonly="readonly"
		@update:model-value="$emit('update:modelValue', $event)"
	/>
	<NumberField
		v-else-if="field.type === FieldType.Number"
		:id="id"
		:field="field"
		:model-value="modelValue"
		:readonly="readonly"
		@update:model-value="$emit('update:modelValue', $event)"
	/>
	<BooleanField
		v-else-if="field.type === FieldType.Boolean"
		:id="id"
		:field="field"
		:model-value="modelValue"
		:readonly="readonly"
		@update:model-value="$emit('update:modelValue', $event)"
	/>
	<MultiselectField
		v-else-if="field.type === FieldType.Multiselect"
		:id="id"
		:field="field"
		:model-value="modelValue"
		:readonly="readonly"
		@update:model-value="$emit('update:modelValue', $event)"
	/>
	<MoodField
		v-else-if="field.type === FieldType.Mood"
		:id="id"
		:field="field"
		:model-value="modelValue"
		:readonly="readonly"
		@update:model-value="$emit('update:modelValue', $event)"
	/>
	<PillBoxField
		v-else-if="field.type === FieldType.PillBox"
		:id="id"
		:field="field"
		:model-value="modelValue"
		:readonly="readonly"
		@update:model-value="$emit('update:modelValue', $event)"
	/>
	<MedicationField
		v-else-if="field.type === FieldType.Medication"
		:id="id"
		:field="field"
		:model-value="modelValue"
		:readonly="readonly"
		@update:model-value="$emit('update:modelValue', $event)"
	/>
	<MarkdownField
		v-else-if="field.type === FieldType.Markdown"
		:id="id"
		:field="field"
		:model-value="modelValue"
		:readonly="readonly"
		@update:model-value="$emit('update:modelValue', $event)"
	/>
	<WeatherField
		v-else-if="field.type === FieldType.Weather"
		:id="id"
		:field="field"
		:model-value="modelValue"
		:readonly="readonly"
		@update:model-value="$emit('update:modelValue', $event)"
	/>
</template>
