<script lang="ts">
import { defineComponent } from "vue";
import type { FieldModelValue } from "./types";
import type { BooleanFieldConfiguration } from "../../../../shared/types";

export default defineComponent({
	name: "BooleanField",
	props: {
		id: { type: String, default: undefined },
		field: {
			type: Object as () => BooleanFieldConfiguration,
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
	computed: {
		checked(): boolean {
			return this.modelValue === "true";
		},
	},
	methods: {
		onChange(event: Event) {
			const checked = (event.target as HTMLInputElement).checked;
			this.$emit("update:modelValue", checked ? "true" : "false");
		},
	},
});
</script>

<template>
	<input
		:id="id"
		type="checkbox"
		:checked="checked"
		:disabled="readonly"
		@change="onChange"
		class="h-4 w-4 rounded border-input bg-background text-primary focus:ring-2 focus:ring-primary"
	/>
</template>