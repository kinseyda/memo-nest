<script lang="ts">
import { defineComponent } from "vue";
import { Label } from "@/components/ui/label";
import FormField from "../fields/FormField.vue";
import { findFormField } from "@/lib/formConfig";
import type {
	FieldSubmission,
	FormConfiguration,
	FormFieldConfiguration,
} from "@shared/types";

export default defineComponent({
	name: "EntryFieldRow",
	components: { Label, FormField },
	props: {
		formConfiguration: {
			type: Object as () => FormConfiguration,
			required: true,
		},
		submission: {
			type: Object as () => FieldSubmission,
			required: true,
		},
	},
	computed: {
		// A submission only carries its field id; the entry snapshot supplies
		// the field definition.
		field(): FormFieldConfiguration | null {
			return findFormField(this.formConfiguration, this.submission.fieldId);
		},
	},
});
</script>

<template>
	<!-- Read-only rows stack the label above the value, matching the editable
	     form layout where the label sits top-left over a full-width control. -->
	<div v-if="field" class="flex flex-col gap-1.5">
		<Label>{{ field.label }}</Label>
		<FormField :field="field" :model-value="submission.value" readonly />
	</div>
</template>
