<script lang="ts">
import { defineComponent } from "vue";

export default defineComponent({
	name: "EmptyState",
	props: {
		text: { type: String, required: true },
	},
});
</script>

<template>
	<p class="muted">{{ text }}</p>
</template>
