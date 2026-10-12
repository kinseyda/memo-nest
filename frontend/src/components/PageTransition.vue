<script lang="ts">
import { defineComponent } from "vue";
import { Motion, HIDDEN, VISIBLE, exitTransition } from "@/lib/motion";

// The shell every route view animates into. It renders the `<section>` the
// views already used, so swapping the root element for this component leaves
// the markup and layout intact. Fallthrough attrs (the `.page` class) land on
// that section instead of piling onto the wrapper node below.
//
// The root is a plain wrapper rather than the animated section itself: the
// router wraps each view in a transition that needs a single root element, and
// a transform on that root would become the containing block for
// absolutely-positioned children. The overlay slot therefore renders its
// content (the FABs) beside the animated section, not inside it, so they stay
// anchored to the layout instead of the section while it animates.
export default defineComponent({
	name: "PageTransition",
	components: { Motion },
	inheritAttrs: false,
	computed: {
		// Entrance pose shared with every other surface that appears on mount.
		// The transition is deliberately left to the root MotionConfig.
		hidden() {
			return HIDDEN;
		},
		visible() {
			return VISIBLE;
		},
		// Leaving reverses arriving at the shared exit speed, faster than the
		// entrance so a screen clears out before the next one arrives.
		hiddenExit() {
			return { ...HIDDEN, transition: exitTransition() };
		},
	},
});
</script>

<template>
	<div>
		<Motion
			as="section"
			:initial="hidden"
			:animate="visible"
			:exit="hiddenExit"
			v-bind="$attrs"
		>
			<slot />
		</Motion>
		<slot name="overlay" />
	</div>
</template>
