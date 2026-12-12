<script lang="ts">
import { defineComponent } from "vue";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import NavSidebar from "../nav/NavSidebar.vue";
import NavDock from "../nav/NavDock.vue";

export default defineComponent({
	name: "AppLayout",
	components: { NavDock, NavSidebar, SidebarInset, SidebarProvider },
	data() {
		return {
			// The sidebar provider only toggles when an `open` v-model
			// listener is attached; without it the update:open emit is lost.
			sidebarOpen: true,
		};
	},
});
</script>

<template>
	<!-- Both nav surfaces stay mounted and are shown or hidden by Tailwind's
		`md` breakpoint: phone-width screens get the dock, everything wider gets
		the sidebar. The switch is in the classes, so no scripted width is
		needed. -->
	<SidebarProvider v-model:open="sidebarOpen" class="min-h-0 flex-1">
		<div class="hidden md:block">
			<NavSidebar />
		</div>
		<SidebarInset>
			<!-- Scrollbar space is reserved on both sides so a scrolling page keeps
			     the same left and right margins; with a right-only gutter the
			     content sits 15px closer to the left edge. -->
			<main
				class="min-h-0 flex-1 overflow-y-auto px-6 py-8 [scrollbar-gutter:stable_both-edges]"
			>
				<slot />
			</main>
		</SidebarInset>
	</SidebarProvider>

	<div class="md:hidden">
		<NavDock />
	</div>
</template>