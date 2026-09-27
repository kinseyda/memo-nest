<script lang="ts">
import { defineComponent } from "vue";

export interface SegmentedToggleOption {
	value: string;
	label: string;
}

// A two-button picker (e.g. "Via email" / "Recovery code", or an editor's
// "Write" / "Preview"). The active button is styled with the primary color so
// the selection reads as the current mode; a segmented control from the
// component library would impose its own accent styling, so this small wrapper
// keeps the look local. `compact` shrinks it to a toolbar-sized control for
// use inside a form field, where the full-width default would dominate.
export default defineComponent({
	name: "SegmentedToggle",
	props: {
		modelValue: { type: String, required: true },
		options: {
			type: Array as () => SegmentedToggleOption[],
			required: true,
		},
		compact: { type: Boolean, default: false },
	},
	emits: ["update:modelValue"],
	computed: {
		// The options always sit on one row: the default spans the available
		// width in equal columns, while the compact form keeps the row only as
		// wide as the buttons need (grid-flow-col places them in a single row
		// without forcing a column count, so a third option would still fit).
		groupClass(): string {
			return this.compact
				? "inline-grid w-auto grid-flow-col"
				: "grid grid-cols-2";
		},
		buttonClass(): string {
			return this.compact ? "px-2.5 py-1 text-xs" : "px-3 py-2 text-sm";
		},
	},
	methods: {
		select(option: SegmentedToggleOption) {
			if (option.value !== this.modelValue) {
				this.$emit("update:modelValue", option.value);
			}
		},
	},
});
</script>

<template>
	<div class="gap-2" :class="groupClass">
		<button
			v-for="option in options"
			:key="option.value"
			type="button"
			class="cursor-pointer rounded-lg border font-medium transition"
			:class="[
				buttonClass,
				option.value === modelValue
					? 'border-primary bg-primary/10 text-primary'
					: 'border-border text-muted-foreground hover:text-foreground',
			]"
			:aria-pressed="option.value === modelValue"
			@click="select(option)"
		>
			{{ option.label }}
		</button>
	</div>
</template>