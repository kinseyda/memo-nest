<script lang="ts">
import { defineComponent } from "vue";

// A settings block with a title, optional description, and optional actions
// (rendered top-right, e.g. a "Generate" button).
export default defineComponent({
	name: "SettingsSection",
	props: {
		title: { type: String, required: true },
		description: { type: String, default: "" },
	},
});
</script>

<template>
	<div class="panel space-y-4 px-5 py-4">
		<div class="row-between">
			<div>
				<h2 class="text-sm font-medium text-foreground">{{ title }}</h2>
				<p v-if="description" class="mt-1 text-xs text-muted-foreground">
					{{ description }}
				</p>
			</div>
			<slot name="actions" />
		</div>
		<slot />
	</div>
</template>