<script lang="ts">
import { defineComponent } from "vue";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import NavSidebar from "../nav/NavSidebar.vue";

export default defineComponent({
	name: "HorizontalLayout",
	components: { SidebarInset, NavSidebar, SidebarProvider },
	data() {
		return {
			// The sidebar provider only toggles when an `open` v-model
			// listener is attached; without it the update:open emit is lost.
			sidebarOpen: true,
		};
	},
	mounted() { },
	methods: {},
});
</script>

<template>
	<SidebarProvider v-model:open="sidebarOpen">
		<NavSidebar />
		<SidebarInset>
			<main class="min-h-0 flex-1 overflow-y-auto px-6 py-8">
				<slot />
			</main>
		</SidebarInset>
	</SidebarProvider>
</template>