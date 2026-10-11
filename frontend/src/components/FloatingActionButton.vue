<script lang="ts">
import { defineComponent } from "vue";
import { Button } from "@/components/ui/button";

export default defineComponent({
	name: "FloatingActionButton",
	components: { Button },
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
	},
});
</script>

<template>
	<Button
		size="icon"
		class="absolute bottom-6 m-4 z-40 size-16 rounded-full shadow-lg"
		:class="positionClasses"
		:aria-label="label"
		:disabled="disabled"
		@click="$emit('click')"
	>
		<slot />
	</Button>
</template>