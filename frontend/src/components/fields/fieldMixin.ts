import { defineComponent } from "vue";
import type { FieldModelValue } from "./types";
import type { FormFieldConfiguration } from "@shared/types";

// Shared contract for every per-type field component: the three common props,
// the update:modelValue emit, and the input clearing normalization. Each field
// component re-declares `field` narrowed to its own configuration.
export default defineComponent({
	name: "FieldMixin",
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
	computed: {
		// Plain text/number inputs bind primitive values only; boolean and
		// multi-select model values never reach them, so fall back to "".
		inputModelValue(): string | number {
			return typeof this.modelValue === "string" ||
				typeof this.modelValue === "number"
				? this.modelValue
				: "";
		},
	},
	methods: {
		// reka-ui's input can emit undefined when a control is cleared; treat
		// that as an empty value so the payload stays a plain string/number.
		updateValue(value: string | number | undefined) {
			this.$emit("update:modelValue", value ?? "");
		},
	},
});
