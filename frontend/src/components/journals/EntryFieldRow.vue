<script lang="ts">
import { defineComponent } from "vue";
import { Label } from "@/components/ui/label";
import FormField from "../fields/FormField.vue";
import type { FieldSubmission } from "@shared/types";

export default defineComponent({
	name: "EntryFieldRow",
	components: { Label, FormField },
	props: {
		submission: {
			type: Object as () => FieldSubmission,
			required: true,
		},
	},
});
</script>

<template>
	<div class="row-between">
		<Label>{{ submission.fieldConfig.label }}</Label>
		<FormField
			:field="submission.fieldConfig"
			:model-value="submission.value"
			readonly
		/>
	</div>
</template>
