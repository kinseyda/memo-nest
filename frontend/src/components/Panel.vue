<script lang="ts">
import { defineComponent } from "vue";

type PanelVariant = "group" | "field" | "error";

// Class strings for the shared panel looks (error/group/field). Kept in the
// component so each look is defined in one place and rendered identically
// wherever it is used.
const VARIANT_CLASSES: Record<PanelVariant, string> = {
	error:
		"flex flex-col gap-4 rounded-xl border border-destructive/40 bg-destructive/10 p-5 text-destructive",
	group: "flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-4",
	// The field panel stacks its inputs in a column; it reserves room on the
	// right for the remove button callers pin to the top-right corner.
	field:
		"relative flex flex-col gap-3 rounded-lg border border-border bg-muted/25 p-3 pr-12",
};

export default defineComponent({
	name: "Panel",
	props: {
		// The element the panel renders as (e.g. "li" inside a list) so callers
		// keep valid semantics without wrapping markup.
		as: { type: String, default: "div" },
		variant: {
			type: String as () => PanelVariant,
			default: "group",
		},
	},
	computed: {
		variantClasses(): string {
			return VARIANT_CLASSES[this.variant];
		},
	},
});
</script>

<template>
	<component :is="as" :class="variantClasses">
		<slot />
	</component>
</template>
