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

	<header class="flex items-center justify-end gap-3 border-b border-slate-800 px-6 py-3">
		<slot name="header-actions" />
	</header>

	<main class="flex-1 px-6 py-8">
		<slot />
	</main>

	<nav-dock></nav-dock>
</template>
