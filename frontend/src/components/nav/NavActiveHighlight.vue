<script lang="ts">
import { defineComponent } from "vue";
import { Motion, SLIDE_SPRING } from "@/lib/motion";
import type { Transition } from "@/lib/motion";
import { useAnimationsStore } from "@/stores/animations";

// The pill behind the active nav item, rendered inside that item. Motion
// matches the pill by layoutId, so moving between sections slides the same
// pill from the old item to the new one instead of two backgrounds
// repainting. `surface` namespaces the id: the sidebar and the dock are both
// mounted with only one shown by the breakpoint, so a shared id would pair a
// hidden pill with a visible one.
export default defineComponent({
	name: "NavActiveHighlight",
	components: { Motion },
	props: {
		surface: { type: String, required: true },
	},
	computed: {
		layoutId(): string {
			return `nav-${this.surface}-active`;
		},
		// Undefined while animations are disabled, so the pill inherits the root
		// zero-duration transition and snaps to the new item.
		transition(): Transition | undefined {
			return useAnimationsStore().disabled ? undefined : SLIDE_SPRING;
		},
	},
});
</script>

<template>
	<Motion
		:layout-id="layoutId"
		:transition="transition"
		data-nav-active-highlight
		class="pointer-events-none absolute inset-0"
	/>
</template>
