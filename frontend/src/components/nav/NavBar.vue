<script lang="ts">
import { defineComponent } from "vue";



export default defineComponent({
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
	<nav class="nav-bar">
		<RouterLink
			class="nav-link"
			active-class="bg-accent text-accent-foreground" :to="{ name: 'entries' }">
			Journal entries
		</RouterLink>
		<RouterLink
			class="nav-link"
			active-class="bg-accent text-accent-foreground" :to="{ name: 'reports' }">
			Reports
		</RouterLink>
		<RouterLink
			class="nav-link"
			active-class="bg-accent text-accent-foreground" :to="{ name: 'config' }">
			Configure forms
		</RouterLink>
		<RouterLink
			class="nav-link"
			active-class="bg-accent text-accent-foreground" :to="{ name: 'account' }">
			Account settings
		</RouterLink>

		<div v-if="$slots['header-actions']" class="ml-auto flex items-center gap-3">
			<slot name="header-actions" />
		</div>
	</nav>
</template>
