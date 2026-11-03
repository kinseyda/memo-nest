<script lang="ts">
import { defineComponent } from "vue";
import { Label } from "@/components/ui/label";
import FormField from "../fields/FormField.vue";
import { findFormField, isLongForm } from "@/lib/formConfig";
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
	// Exposed through the instance because Options API templates cannot see
	// imported bindings.
	methods: { isLongForm },
});
</script>

<template>
	<!-- A long-form answer is a document rather than a compact value, so it
	     stacks under its label at full width instead of sharing the fixed value
	     column. -->
	<div v-if="field && isLongForm(field)" class="flex flex-col gap-1.5">
		<Label>{{ field.label }}</Label>
		<FormField :field="field" :model-value="submission.value" readonly />
	</div>
	<div v-else-if="field" class="row-between">
		<Label>{{ field.label }}</Label>
		<!-- Read-only rows keep a fixed value column; the editable form is the
		     only place the inputs stretch to full width. -->
		<div class="flex w-52 justify-end">
			<FormField :field="field" :model-value="submission.value" readonly />
		</div>
	</div>
</template>
