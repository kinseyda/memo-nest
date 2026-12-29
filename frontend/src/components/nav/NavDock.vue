<script lang="ts">
import { defineComponent } from "vue";
import SyncControl from "@/components/SyncControl.vue";
import NavActiveHighlight from "@/components/nav/NavActiveHighlight.vue";
import { MotionSpan, NAV_ACTIVE_SCALE } from "@/lib/motion";
import { NAV_ITEMS, isNavItemActive, type NavItem } from "@/lib/navigation";

export default defineComponent({
	name: "NavDock",
	components: {
		SyncControl,
		NavActiveHighlight,
		MotionSpan,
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
				class="nav-link relative flex h-full w-full flex-col items-center gap-1"
				:class="{ 'text-accent-foreground': isActive(item) }"
				:aria-current="isActive(item) ? 'page' : undefined"
				:data-tour="`nav-${item.routeName}`"
				:to="{ name: item.routeName }"
			>
				<NavActiveHighlight
					v-if="isActive(item)"
					surface="dock"
					class="rounded-lg bg-accent"
				/>
				<MotionSpan class="relative inline-flex" :animate="iconPose(item)">
					<component :is="item.icon" class="h-8 w-8" />
				</MotionSpan>
				<span class="relative text-xs">
					{{ item.title }}
				</span>
			</RouterLink>
		</nav>
	</div>
</template>
