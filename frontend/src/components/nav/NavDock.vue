<script lang="ts">
import { defineComponent } from "vue";
import SyncStatus from "@/components/SyncStatus.vue";

import { ChartColumn, Form, NotebookPen, Settings } from "@lucide/vue"; 

export default defineComponent({
	components: {
		Form,
		NotebookPen,
		ChartColumn,
		Settings,
		SyncStatus,
	},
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
<SyncStatus />
	<nav class="nav-bar justify-evenly">
		<RouterLink
class="nav-link flex flex-col items-center gap-1 h-full w-full"
			active-class="bg-accent text-accent-foreground" :to="{ name: 'entries' }">
		<NotebookPen class="h-8 w-8" />
			<span class="text-xs">
				Journal
			</span>
		</RouterLink>
		<RouterLink
class="nav-link flex flex-col items-center gap-1 h-full w-full"
			active-class="bg-accent text-accent-foreground" :to="{ name: 'reports' }">
		<ChartColumn class="h-8 w-8" />
			<span class="text-xs">
				Stats
			</span>
		</RouterLink>
		<RouterLink
class="nav-link flex flex-col items-center gap-1 h-full w-full"
			active-class="bg-accent text-accent-foreground" :to="{ name: 'config' }">
		<Form class="h-8 w-8" />
			<span class="text-xs">
				Configure
			</span>
		</RouterLink>
		<RouterLink
class="nav-link flex flex-col items-center gap-1 h-full w-full"
			active-class="bg-accent text-accent-foreground" :to="{ name: 'account' }">
		<Settings class="h-8 w-8" />
			<span class="text-xs">
				Settings
			</span>
		</RouterLink>
	</nav>
</template>
