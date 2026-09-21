<script lang="ts">
import { defineComponent } from "vue";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldType } from "../../../../shared/types";
import type { FieldValue } from "../../../../shared/types";

export default defineComponent({
	name: "EntryFieldRow",
	components: { Input, Label },
	props: {
		fieldValue: {
			type: Object as () => FieldValue,
			required: true,
		},
	},
	data() {
		return { FieldType };
	},
});
</script>

<template>
	<div class="row-between">
		<Label>{{ fieldValue.fieldConfig.label }}</Label>
		<Input
			v-if="fieldValue.fieldConfig.type === FieldType.Text"
			:model-value="fieldValue.value"
			readonly
			class="w-52"
		/>
		<Input
			v-else-if="fieldValue.fieldConfig.type === FieldType.Number"
			:model-value="fieldValue.value"
			readonly
			class="w-52"
		/>
		<input
			v-else-if="fieldValue.fieldConfig.type === FieldType.Boolean"
			type="checkbox"
			:checked="fieldValue.value === 'true'"
			disabled
			class="h-4 w-4 rounded border-input bg-background text-primary focus:ring-2 focus:ring-primary"
		/>
		<p v-else class="w-52 text-sm text-foreground">
			{{ fieldValue.value || "—" }}
		</p>
	</div>
</template>