<script lang="ts">
import { defineComponent } from "vue";
import { Label } from "@/components/ui/label";
import FormField from "../fields/FormField.vue";
import { isLongForm } from "@/lib/formConfig";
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
	// Exposed through the instance because Options API templates cannot see
	// imported bindings.
	methods: { isLongForm },
});
</script>

<template>
	<!-- A long-form answer is a document rather than a compact value, so it
	     stacks under its label at full width instead of sharing the fixed value
	     column. -->
	<div v-if="isLongForm(submission.fieldConfig)" class="flex flex-col gap-1.5">
		<Label>{{ submission.fieldConfig.label }}</Label>
		<FormField
			:field="submission.fieldConfig"
			:model-value="submission.value"
			readonly
		/>
	</div>
	<div v-else class="row-between">
		<Label>{{ submission.fieldConfig.label }}</Label>
		<!-- Read-only rows keep a fixed value column; the editable form is the
		     only place the inputs stretch to full width. -->
		<div class="flex w-52 justify-end">
			<FormField
				:field="submission.fieldConfig"
				:model-value="submission.value"
				readonly
			/>
		</div>
	</div>
</template>
