<script lang="ts">
import { defineComponent } from "vue";
import { Label } from "@/components/ui/label";
import FormField from "../fields/FormField.vue";
import type { FieldValue } from "../../../../shared/types";

export default defineComponent({
	name: "EntryFieldRow",
	components: { Label, FormField },
	props: {
		fieldValue: {
			type: Object as () => FieldValue,
			required: true,
		},
	},
});
</script>

<template>
	<div class="row-between">
		<Label>{{ fieldValue.fieldConfig.label }}</Label>
		<FormField
			:field="fieldValue.fieldConfig"
			:model-value="fieldValue.value"
			readonly
		/>
	</div>
</template>