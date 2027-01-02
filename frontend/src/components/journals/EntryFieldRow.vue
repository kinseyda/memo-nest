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
		<div class="flex items-center gap-2">
			<Label>{{ field.label }}</Label>
			<!-- Marks the field that represents the day on the journal list and
			     tiles, matching the day preview badge in the form configurator. -->
			<span
				v-if="field.summary"
				class="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-accent-foreground"
			>
				Day preview
			</span>
		</div>
		<FormField :field="field" :model-value="submission.value" readonly />
	</div>
</template>
