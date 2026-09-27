<script lang="ts">
import { defineComponent } from "vue";
import { FieldType } from "@shared/types";
import type { FormFieldConfiguration } from "@shared/types";
import TextField from "./TextField.vue";
import NumberField from "./NumberField.vue";
import BooleanField from "./BooleanField.vue";
import MultiselectField from "./MultiselectField.vue";
import MoodField from "./MoodField.vue";
import PillBoxField from "./PillBoxField.vue";
import type { FieldModelValue } from "./types";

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
</template>
