<script lang="ts">
import { defineComponent } from "vue";
import { Input } from "@/components/ui/input";
import type { FieldModelValue } from "./types";
import type { TextFieldConfiguration } from "../../../../shared/types";

export default defineComponent({
	name: "TextField",
	components: { Input },
	props: {
		id: { type: String, default: undefined },
		// The field configuration future-proofs per-type customization (e.g.
		// placeholders, input masks) without changing the shared interface.
		field: {
			type: Object as () => TextFieldConfiguration,
			required: true,
		},
		modelValue: {
			type: [String, Number] as unknown as () => FieldModelValue,
			default: "",
		},
		readonly: { type: Boolean, default: false },
	},
	emits: {
		"update:modelValue": (_value: FieldModelValue) => true,
	},
	methods: {
		// reka-ui's input can emit undefined when a control is cleared; treat
		// that as an empty value so the payload stays a plain string/number.
		updateValue(value: string | number | undefined) {
			this.$emit("update:modelValue", value ?? "");
		},
	},
});
</script>

<template>
	<Input
		:id="id"
		:model-value="modelValue"
		type="text"
		:readonly="readonly"
		class="w-52"
		@update:model-value="updateValue"
	/>
</template>