<script lang="ts">
import { defineComponent } from "vue";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
	Motion,
	SETTLE_SPRING,
	FAB_HOVER,
	FAB_PRESS,
	POP_HIDDEN,
	POP_VISIBLE,
	animatedTransition,
	exitTransition,
} from "@/lib/motion";

// The floating action button that anchors form actions over the content. Built
// on the shared button styles so it keeps the palette and focus ring, but
// rendered through Motion so it can pop in and give hover/press feedback.
export default defineComponent({
	name: "FloatingActionButton",
	components: { Motion },
	props: {
		label: { type: String, required: true },
		position: {
			type: String as () => "left" | "right",
			default: "right",
		},
		disabled: { type: Boolean, default: false },
	},
	emits: ["click"],
	computed: {
		positionClasses(): string {
			// Anchored to the layout's content container (SidebarInset) so the
			// button stays inside the view, clear of the sidebar and nav dock.
			return this.position === "left" ? "left-4" : "right-4";
		},
		classes(): string {
			// cn (tailwind-merge) drops the base icon size and radius in favour
			// of the larger, fully round FAB shape, and replaces the base
			// transition-all with a colour-only transition: a CSS transition on
			// transform/opacity would lag behind motion's per-frame writes and
			// break the entrance into stages.
			return cn(
				buttonVariants({ size: "icon" }),
				"transition-colors absolute bottom-6 m-4 z-40 size-16 rounded-full shadow-lg",
				this.positionClasses,
			);
		},
		// A scale pop rather than the shared rise: the FAB arrives in place,
		// fading in while growing from nothing.
		hidden() {
			return POP_HIDDEN;
		},
		visible() {
			return POP_VISIBLE;
		},
		// Leaving reverses arriving at the shared exit speed, faster than the
		// entrance so the FAB clears out with the screen it sits over.
		hiddenExit() {
			return { ...this.hidden, transition: exitTransition() };
		},
		// The button owns a box-shadow, which scales with the transform, so the
		// entrance (and hover grow) settle without the default spring's
		// overshoot that would briefly swell the shadow past its resting size.
		// Returns undefined while animations are disabled so the button snaps
		// with the rest of the app instead of tweening its opacity.
		entranceTransition() {
			return animatedTransition(SETTLE_SPRING);
		},
		// Separate from the entrance so the press spring stays snappy instead
		// of inheriting the gentler default.
		whilePress() {
			return FAB_PRESS;
		},
		whileHover() {
			return FAB_HOVER;
		},
	},
});
</script>

<template>
	<Motion
		as="button"
		type="button"
		:class="classes"
		:aria-label="label"
		:disabled="disabled"
		:initial="hidden"
		:animate="visible"
		:exit="hiddenExit"
		:transition="entranceTransition"
		:while-hover="whileHover"
		:while-press="whilePress"
		@click="$emit('click')"
	>
		<slot />
	</Motion>
</template>
