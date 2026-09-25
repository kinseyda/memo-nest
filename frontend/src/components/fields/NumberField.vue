<script lang="ts">
import { defineComponent } from "vue";
import { Input } from "@/components/ui/input";
import fieldMixin from "./fieldMixin";
import type { NumberFieldConfiguration } from "@shared/types";

export default defineComponent({
	name: "NumberField",
	components: { Input },
	mixins: [fieldMixin],
	props: {
		field: {
			type: Object as () => NumberFieldConfiguration,
			required: true,
		},
	},
});
</script>

<template>
	<Input
		:id="id"
		:model-value="inputModelValue"
		type="number"
		:readonly="readonly"
		class="w-full text-right"
		@update:model-value="updateValue"
	/>
</template>
