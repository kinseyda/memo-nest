<script lang="ts">
import { defineComponent } from "vue";

export default defineComponent({
	name: "LoadingState",
	props: {
		text: { type: String, default: "Loading…" },
	},
});
</script>

<template>
	<p class="muted">{{ text }}</p>
</template>
