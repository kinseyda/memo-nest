<script lang="ts">
import { defineComponent } from "vue";
import { Slider } from "@/components/ui/slider";
import type { FieldModelValue } from "./types";
import type { MoodFieldConfiguration } from "../../../../shared/types";

export default defineComponent({
	name: "MoodField",
	components: { Slider },
	props: {
		id: { type: String, default: undefined },
		field: {
			type: Object as () => MoodFieldConfiguration,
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
		// Normalize the stored (string) value into the slider's numeric range.
		current(): number {
			const value = Number(this.modelValue);
			if (!Number.isFinite(value)) return 1;
			return Math.min(Math.max(1, value), this.field.max);
		},
	},
	methods: {
		onChange(values: number[] | undefined) {
			this.$emit("update:modelValue", values?.[0] ?? 1);
		},
	},
});
</script>

<template>
	<p v-if="readonly" class="w-52 text-sm text-foreground">
		{{ current }} / {{ field.max }}
	</p>
	<div v-else class="flex w-52 items-center gap-3">
		<Slider
			:id="id"
			:model-value="[current]"
			:min="1"
			:max="field.max"
			:step="1"
			class="flex-1"
			@update:model-value="onChange"
		/>
		<span class="w-8 shrink-0 text-right text-sm text-muted-foreground">
			{{ current }}/{{ field.max }}
		</span>
	</div>
</template>