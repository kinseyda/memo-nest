<script lang="ts">
import { defineComponent } from "vue";
import { RouterLink } from "vue-router";
import AppLogo from "@/components/AppLogo.vue";
import SyncControl from "@/components/SyncControl.vue";
import NavActiveHighlight from "@/components/nav/NavActiveHighlight.vue";
import { MotionSpan, NAV_ACTIVE_SCALE } from "@/lib/motion";
import { NAV_ITEMS, isNavItemActive, type NavItem } from "@/lib/navigation";
import {
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarGroup,
	SidebarGroupLabel,
	SidebarHeader,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarTrigger,
} from "@/components/ui/sidebar";

export default defineComponent({
	name: "NavSidebar",
	components: {
		AppLogo,
		NavActiveHighlight,
		RouterLink,
		SyncControl,
		MotionSpan,
		Sidebar,
		SidebarContent,
		SidebarFooter,
		SidebarGroup,
		SidebarGroupLabel,
		SidebarHeader,
		SidebarMenu,
		SidebarMenuButton,
		SidebarMenuItem,
		SidebarTrigger,
	},
	data() {
		return {
			menu: NAV_ITEMS,
		};
	},
	methods: {
		isActive(item: NavItem): boolean {
			return isNavItemActive(item, this.$route.name);
		},
		// The active item's icon grows to mark the current screen.
		iconPose(item: NavItem) {
			return { scale: this.isActive(item) ? NAV_ACTIVE_SCALE : 1 };
		},
	},
});
</script>

<template>
	<Sidebar collapsible="icon">
		<SidebarHeader class="h-32">
			<SidebarMenu
				class="flex-row items-center content-between gap-2 group-data-[collapsible=icon]:items-start group-data-[collapsible=icon]:flex-col"
			>
				<SidebarMenuItem class="grow min-w-12">
					<SidebarMenuButton
						size="lg"
						as-child
						class="group-data-[collapsible=icon]:w-full! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-2!"
					>
						<RouterLink :to="{ name: 'entries' }" class="flex flex-row gap-2">
							<div
								class="grid aspect-square size-8 place-items-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground"
							>
								<AppLogo class="size-6" />
							</div>
							<div
								class="grid flex-1 grow text-left leading-tight group-data-[collapsible=icon]:hidden"
							>
								<span class="truncate font-semibold">MemoNest</span>
							</div>
						</RouterLink>
					</SidebarMenuButton>
				</SidebarMenuItem>
				<SidebarMenuItem
					class="shrink-0 group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:justify-center"
				>
					<SidebarTrigger class="size-12" />
				</SidebarMenuItem>
			</SidebarMenu>
		</SidebarHeader>

		<SidebarContent>
			<SidebarGroup>
				<!-- <SidebarGroupLabel>Navigation</SidebarGroupLabel> -->
				<SidebarMenu class="flex flex-col justify-center grow gap-4 min-w-0">
					<SidebarMenuItem v-for="item in menu" :key="item.routeName">
						<SidebarMenuButton
							as-child
							:is-active="isActive(item)"
							:tooltip="item.title"
							:size="'lg'"
							class="relative overflow-visible px-4 py-2 group-data-[collapsible=icon]:px-4! group-data-[collapsible=icon]:py-0! group-data-[collapsible=icon]:gap-0 data-[active=true]:bg-transparent"
						>
							<RouterLink
								:to="{ name: item.routeName }"
								:data-tour="`nav-${item.routeName}`"
							>
								<NavActiveHighlight
									v-if="isActive(item)"
									surface="sidebar"
									class="rounded-md bg-sidebar-accent"
								/>
								<MotionSpan class="relative inline-flex" :animate="iconPose(item)">
									<component :is="item.icon" class="size-4" />
								</MotionSpan>
								<span
									class="relative truncate min-w-0 max-w-48 transition-[max-width,opacity] duration-150 ease-out group-data-[collapsible=icon]:max-w-0 group-data-[collapsible=icon]:opacity-0 group-data-[collapsible=icon]:duration-0 group-data-[collapsible=icon]:delay-0"
									>{{ item.title }}</span
								>
							</RouterLink>
						</SidebarMenuButton>
					</SidebarMenuItem>
				</SidebarMenu>
			</SidebarGroup>
		</SidebarContent>

		<SidebarFooter>
			<SyncControl />
		</SidebarFooter>
	</Sidebar>
</template>
