<script lang="ts">
import { defineComponent } from "vue";
import { Button } from "@/components/ui/button";
import Panel from "@/components/Panel.vue";

// Error panel used by the loading/error/empty trios. The optional action
// (usually "Back to…") is emitted so each view supplies its own handler.
export default defineComponent({
	name: "ErrorState",
	components: { Button, Panel },
	props: {
		error: { type: String, required: true },
		actionLabel: { type: String, default: "" },
	},
	emits: ["action"],
});
</script>

<template>
	<Panel variant="error">
		<p>{{ error }}</p>
		<Button
			v-if="actionLabel"
			variant="outline"
			class="self-start"
			@click="$emit('action')"
		>
			{{ actionLabel }}
		</Button>
	</Panel>
</template>