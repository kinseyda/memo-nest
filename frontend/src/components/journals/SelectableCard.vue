<script lang="ts">
import { defineComponent } from "vue";

// The row shell for compact selectable rows (entries lists), kept separate
// from the panel variant which reuses the shared `.panel` utility.
const ROW_SHELL =
	"flex items-center gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3";

export default defineComponent({
	name: "SelectableCard",
	props: {
		// The element the card renders as (e.g. "li" or "article") so list
		// semantics stay valid without extra wrappers.
		as: { type: String, default: "div" },
		variant: {
			type: String as () => "panel" | "row",
			default: "panel",
		},
		// When false the card renders as a plain, non-interactive container so
		// grids whose actions live on nested controls don't hint at selection.
		selectable: { type: Boolean, default: true },
	},
	emits: ["select"],
	computed: {
		shellClasses(): string {
			return this.variant === "panel" ? "panel" : ROW_SHELL;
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
	<component
		:is="as"
		:class="[
			shellClasses,
			selectable
				? 'cursor-pointer transition duration-150 hover:border-primary/50 hover:bg-accent/30 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none'
				: '',
		]"
		:role="selectable ? 'button' : undefined"
		:tabindex="selectable ? 0 : undefined"
		@click="select"
		@keydown="onKeydown"
	>
		<slot />
	</component>
</template>
