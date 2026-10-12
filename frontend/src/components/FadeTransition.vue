<script lang="ts">
import { defineComponent } from "vue";
import { Motion, HIDDEN, VISIBLE, staggerTransition } from "@/lib/motion";
import type { Transition } from "@/lib/motion";

// Fades a subtree in when it mounts — the loading/error/empty swaps that key
// content branches off view state. The optional index slots the fade into a
// stagger sequence; it is routed through the motion seam so a
// disabled-animations user gets no delay at all, just the instant swap the
// root MotionConfig enforces.
export default defineComponent({
	name: "FadeTransition",
	components: { Motion },
	inheritAttrs: false,
	props: {
		// The item's position in a stagger sequence, or -1 for a plain fade
		// with no delay.
		index: { type: Number, default: -1 },
	},
	computed: {
		hidden() {
			return HIDDEN;
		},
		visible() {
			return VISIBLE;
		},
		transition(): Transition | undefined {
			return this.index >= 0 ? staggerTransition(this.index) : undefined;
		},
	},
});
</script>

<template>
	<Motion
		:initial="hidden"
		:animate="visible"
		:transition="transition"
		v-bind="$attrs"
	>
		<slot />
	</Motion>
</template>