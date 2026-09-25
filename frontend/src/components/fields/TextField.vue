<script lang="ts">
import { defineComponent } from "vue";
import { Input } from "@/components/ui/input";
import fieldMixin from "./fieldMixin";
import type { TextFieldConfiguration } from "@shared/types";

export default defineComponent({
	name: "TextField",
	components: { Input },
	mixins: [fieldMixin],
	props: {
		// The field configuration future-proofs per-type customization (e.g.
		// placeholders, input masks) without changing the shared interface.
		field: {
			type: Object as () => TextFieldConfiguration,
			required: true,
		},
	},
});
</script>

<template>
	<Input
		:id="id"
		:model-value="inputModelValue"
		type="text"
		:readonly="readonly"
		class="w-full text-right"
		@update:model-value="updateValue"
	/>
</template>
