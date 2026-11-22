<script lang="ts">
import { defineComponent } from "vue";
import type { PropType } from "vue";
import { resolveFormIcon } from "@/lib/formIcons";

// A form's configured icon, resolved through the curated registry with a
// default fallback. Decorative next to the form name, so it hides from
// assistive tech; pass sizing via class like any Lucide icon.
export default defineComponent({
	name: "FormIcon",
	props: {
		icon: {
			type: String as PropType<string | undefined>,
			default: undefined,
		},
	},
	computed: {
		component() {
			return resolveFormIcon(this.icon);
		},
	},
});
</script>

<template>
	<component :is="component" aria-hidden="true" />
</template>
