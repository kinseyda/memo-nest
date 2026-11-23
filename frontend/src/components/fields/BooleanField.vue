<script lang="ts">
import { defineComponent } from "vue";
import { Checkbox } from "@/components/ui/checkbox";
import fieldMixin from "./fieldMixin";
import type { BooleanFieldConfiguration } from "@shared/types";

export default defineComponent({
	name: "BooleanField",
	components: { Checkbox },
	mixins: [fieldMixin],
	props: {
		field: {
			type: Object as () => BooleanFieldConfiguration,
			required: true,
		},
	},
	computed: {
		checked(): boolean {
			// Stored booleans may be real booleans or the "true"/"false" string
			// form; both mean the same thing.
			return this.modelValue === true || this.modelValue === "true";
		},
	},
	methods: {
		onChange(checked: boolean | "indeterminate") {
			this.$emit("update:modelValue", checked === true);
		},
	},
});
</script>

<template>
	<div class="flex justify-start">
		<Checkbox
			:id="id"
			:model-value="checked"
			:disabled="readonly"
			@update:model-value="onChange"
		/>
	</div>
</template>
