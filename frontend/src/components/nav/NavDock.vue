<script lang="ts">
import { defineComponent } from "vue";
import SyncControl from "@/components/SyncControl.vue";
import { NAV_ITEMS, isNavItemActive, type NavItem } from "@/lib/navigation";

export default defineComponent({
	name: "NavDock",
	components: {
		SyncControl,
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
	},
});
</script>

<template>
	<SyncControl />
	<nav class="nav-bar justify-evenly">
		<RouterLink
			v-for="item in menu"
			:key="item.routeName"
			class="nav-link flex flex-col items-center gap-1 h-full w-full"
			:class="{ 'bg-accent text-accent-foreground': isActive(item) }"
			:aria-current="isActive(item) ? 'page' : undefined"
			:to="{ name: item.routeName }"
		>
			<component :is="item.icon" class="h-8 w-8" />
			<span class="text-xs">
				{{ item.title }}
			</span>
		</RouterLink>
	</nav>
</template>
