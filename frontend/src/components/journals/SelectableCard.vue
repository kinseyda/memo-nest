<script lang="ts">
import { defineComponent } from "vue";
import {
	Motion,
	HIDDEN,
	VISIBLE,
	SELECT_PRESS,
	staggerTransition,
} from "@/lib/motion";
import type { Transition } from "@/lib/motion";

// The row shell for compact selectable rows (entries lists), kept separate
// from the panel variant which reuses the shared `.panel` utility.
const ROW_SHELL =
	"flex items-center gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3";

export default defineComponent({
	name: "SelectableCard",
	components: { Motion },
	props: {
		// The element the card renders as (e.g. "li" or "article") so list
		// semantics stay valid without extra wrappers. Narrowed to the tags
		// used today because the motion component's `as` is a closed union.
		as: {
			type: String as () => "div" | "li" | "article",
			default: "div",
		},
		variant: {
			type: String as () => "panel" | "row",
			default: "panel",
		},
		// When false the card renders as a plain, non-interactive container so
		// grids whose actions live on nested controls don't hint at selection.
		selectable: { type: Boolean, default: true },
		// The card's position in the list's stagger sequence, passed by the
		// parent grid so items cascade instead of arriving in lockstep.
		entranceIndex: { type: Number, default: 0 },
	},
	emits: ["select"],
	computed: {
		shellClasses(): string {
			return this.variant === "panel" ? "panel" : ROW_SHELL;
		},
		// Entrance pose shared with other surfaces; the per-animation
		// transition is deliberately omitted so the root MotionConfig default
		// governs it.
		hidden() {
			return HIDDEN;
		},
		visible() {
			return VISIBLE;
		},
		// The card's slot in the stagger sequence. Routed through the seam's
		// helper so a disabled-animations user gets the root's instant swap
		// instead of a per-card delay.
		entranceTransition(): Transition | undefined {
			return staggerTransition(this.entranceIndex);
		},
		// Press feedback only makes sense on cards the user can select; the
		// shared pose keeps the compress consistent with the other selectable
		// surfaces (entry tiles, theme swatches).
		whilePress() {
			return this.selectable ? SELECT_PRESS : undefined;
		},
	},
	methods: {
		select() {
			if (!this.selectable) return;
			this.$emit("select");
		},
		onKeydown(event: KeyboardEvent) {
			// A key event bubbling up from a nested control (e.g. a delete
			// button) must not activate the card; only a direct press on the
			// card's own box does.
			if (!this.selectable) return;
			if (event.target !== event.currentTarget) return;
			if (event.key === "Enter" || event.key === " ") {
				event.preventDefault();
				this.$emit("select");
			}
		},
	},
});
</script>

<template>
	<Motion
		:as="as"
		:class="[
			shellClasses,
			selectable
				? 'cursor-pointer touch-manipulation transition-[background-color,border-color,box-shadow] duration-150 hover:border-primary/50 hover:bg-accent/30 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none'
				: '',
		]"
		:initial="hidden"
		:animate="visible"
		:transition="entranceTransition"
		:while-press="whilePress"
		:role="selectable ? 'button' : undefined"
		:tabindex="selectable ? 0 : undefined"
		@click="select"
		@keydown="onKeydown"
	>
		<slot />
	</Motion>
</template>
