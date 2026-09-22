<script lang="ts">
import { defineComponent } from "vue";


import NavDock from "../nav/NavDock.vue";

export default defineComponent({
	components: { NavDock },
	data() {
		return {
		};
	},
	mounted() {
	},
	methods: {

	},
});
</script>

<template>

<!-- The relative wrapper mirrors SidebarInset: it spans the content area so
		absolutely-positioned children (e.g. floating action buttons) can anchor
		to it instead of the viewport, staying clear of the nav dock. -->
	<div class="relative flex min-h-0 flex-1 flex-col">
		<main class="min-h-0 flex-1 overflow-y-auto px-6 py-8">
			<slot />
		</main>
	</div>

	<nav-dock></nav-dock>
</template>
