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
	<!-- The status pill floats clear of the dock rather than taking a row in it:
     the dock is a full row of fixed targets at the thumb already. Anchored to
     the dock so it rides above it whatever height the links take, and kept low
     and hard against the edge so it clears the left FAB, which is anchored to
     the content container directly above. -->
	<div class="relative">
		<div class="absolute bottom-full left-2 mb-2">
			<SyncControl />
		</div>
		<nav class="nav-bar justify-evenly">
			<RouterLink
				v-for="item in menu"
				:key="item.routeName"
				class="nav-link flex h-full w-full flex-col items-center gap-1"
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
	</div>
</template>
