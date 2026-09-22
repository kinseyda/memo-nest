<script lang="ts">
import { defineComponent } from "vue";
import type { FieldModelValue } from "./types";
import type { MultiselectFieldConfiguration } from "../../../../shared/types";

export default defineComponent({
	name: "MultiselectField",
	props: {
		id: { type: String, default: undefined },
		field: {
			type: Object as () => MultiselectFieldConfiguration,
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
		onChange(event: Event) {
			this.$emit(
				"update:modelValue",
				(event.target as HTMLSelectElement).value,
			);
		},
	},
});
</script>

<template>
	<p v-if="readonly" class="w-52 text-sm text-foreground">
		{{ modelValue || "—" }}
	</p>
	<select
		v-else
		:id="id"
		:value="modelValue"
		@change="onChange"
		class="input w-52"
	>
		<option v-for="option in field.options" :key="option" :value="option">
			{{ option }}
		</option>
	</select>
</template>