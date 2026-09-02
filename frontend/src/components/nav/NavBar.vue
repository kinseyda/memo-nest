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
	<nav class="flex items-center gap-1 border-b border-slate-800 px-6 py-3">
		<RouterLink
			class="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-400 transition hover:bg-slate-800/60 hover:text-slate-200"
			active-class="bg-slate-800 text-slate-100" :to="{ name: 'entries' }">
			Journal entries
		</RouterLink>
		<RouterLink
			class="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-400 transition hover:bg-slate-800/60 hover:text-slate-200"
			active-class="bg-slate-800 text-slate-100" :to="{ name: 'reports' }">
			Reports
		</RouterLink>
		<RouterLink
			class="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-400 transition hover:bg-slate-800/60 hover:text-slate-200"
			active-class="bg-slate-800 text-slate-100" :to="{ name: 'config' }">
			Configure forms
		</RouterLink>
		<RouterLink
			class="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-400 transition hover:bg-slate-800/60 hover:text-slate-200"
			active-class="bg-slate-800 text-slate-100" :to="{ name: 'account' }">
			Account settings
		</RouterLink>
	</nav>
</template>
