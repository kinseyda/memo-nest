<script lang="ts">
import { defineComponent } from "vue";
import { Label } from "@/components/ui/label";

// Wraps a labeled control (usually one of the app's form fields). The slot
// receives `inputId` so callers bind it as the control's id — the id lives in
// exactly one place (the label's `for`) and clicking the label focuses it.
export default defineComponent({
	name: "FormFieldGroup",
	components: { Label },
	props: {
		label: { type: String, required: true },
		for: { type: String, required: true },
		hint: { type: String, default: "" },
	},
});
</script>

<template>
	<div>
		<Label :for="for" class="mb-2 block">{{ label }}</Label>
		<slot :input-id="for" />
		<p v-if="hint" class="mt-1 text-xs text-muted-foreground">{{ hint }}</p>
	</div>
</template>