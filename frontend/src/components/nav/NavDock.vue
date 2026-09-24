<script lang="ts">
import { defineComponent } from "vue";
import SyncControl from "@/components/SyncControl.vue";
import { NAV_ITEMS } from "@/lib/navigation";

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
});
</script>

<template>
	<SyncControl />
	<nav class="nav-bar justify-evenly">
		<RouterLink
			v-for="item in menu"
			:key="item.routeName"
			class="nav-link flex flex-col items-center gap-1 h-full w-full"
			active-class="bg-accent text-accent-foreground"
			:to="{ name: item.routeName }"
		>
			<component :is="item.icon" class="h-8 w-8" />
			<span class="text-xs">
				{{ item.title }}
			</span>
		</RouterLink>
	</nav>
</template>
