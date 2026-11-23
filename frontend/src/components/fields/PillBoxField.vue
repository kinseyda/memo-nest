<script lang="ts">
import { defineComponent } from "vue";
import { Badge } from "@/components/ui/badge";
import fieldMixin from "./fieldMixin";
import type { PillBoxFieldConfiguration } from "@shared/types";

export default defineComponent({
	name: "PillBoxField",
	components: { Badge },
	mixins: [fieldMixin],
	props: {
		field: {
			type: Object as () => PillBoxFieldConfiguration,
			required: true,
		},
	},
	data() {
		return {
			// The pills are the field's main control rather than a status marker,
			// so they read a step larger than the badge defaults in both the
			// entry form and the read-only row.
			pillSize: "px-3 py-1 text-sm",
		};
	},
	computed: {
		// The model binds as a list of selected options, but a stored value may
		// be a single option string; normalize both to a list.
		selected(): string[] {
			const value = this.modelValue;
			if (Array.isArray(value)) return value;
			return typeof value === "string" && value ? [value] : [];
		},
	},
	methods: {
		isSelected(option: string): boolean {
			return this.selected.includes(option);
		},
		toggle(option: string) {
			const next = this.isSelected(option)
				? this.selected.filter((item) => item !== option)
				: [...this.selected, option];
			// Emit in the field's option order rather than the order the pills
			// were clicked, so read-only rows and summary lines stay stable.
			this.$emit(
				"update:modelValue",
				this.field.options.filter((item) => next.includes(item)),
			);
		},
		// The badge variants only carry hover styles for anchors, so the pills
		// supply their own: selected pills are already filled and only need the
		// pointer affordance.
		pillClass(option: string): string {
			return this.isSelected(option)
				? "cursor-pointer"
				: "cursor-pointer hover:bg-accent hover:text-accent-foreground";
		},
	},
});
</script>

<template>
	<div
		v-if="readonly"
		class="flex w-full flex-wrap items-center justify-start gap-1"
	>
		<Badge
			v-for="option in selected"
			:key="option"
			variant="secondary"
			:class="pillSize"
		>
			{{ option }}
		</Badge>
		<p v-if="!selected.length" class="text-sm text-foreground">—</p>
	</div>
	<!-- The field label points `for` at this element, which is a div rather than
	     a labelable control, so the group is named explicitly instead. -->
	<div
		v-else
		:id="id"
		role="group"
		:aria-label="field.label"
		class="flex w-full flex-wrap items-center gap-2"
	>
		<Badge
			v-for="option in field.options"
			:key="option"
			as="button"
			type="button"
			:variant="isSelected(option) ? 'default' : 'outline'"
			:aria-pressed="isSelected(option)"
			:class="[pillSize, pillClass(option)]"
			@click="toggle(option)"
		>
			{{ option }}
		</Badge>
	</div>
</template>
