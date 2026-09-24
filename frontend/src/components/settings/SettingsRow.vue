<script lang="ts">
import { defineComponent } from "vue";

// One settings entry (e.g. username/email readouts) as a single line of
// label + value. Read-only by design; rows with interactive controls should
// use SettingsSection instead.
export default defineComponent({
	name: "SettingsRow",
	props: {
		label: { type: String, required: true },
	},
});
</script>

<template>
	<div class="panel row-between px-5 py-4">
		<span class="text-sm font-medium text-foreground">{{ label }}</span>
		<span class="text-sm text-muted-foreground">
			<slot />
		</span>
	</div>
</template>