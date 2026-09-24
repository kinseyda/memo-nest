<script lang="ts">
import { defineComponent } from "vue";

export interface SegmentedToggleOption {
	value: string;
	label: string;
}

// A two-button picker (e.g. "Via email" / "Recovery code"). The active button
// is styled with the primary color so the selection reads as the current mode;
// a segmented control from the component library would impose its own accent
// styling, so this small wrapper keeps the look local to the one usage.
export default defineComponent({
	name: "SegmentedToggle",
	props: {
		modelValue: { type: String, required: true },
		options: {
			type: Array as () => SegmentedToggleOption[],
			required: true,
		},
	},
	emits: ["update:modelValue"],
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
	<div class="grid grid-cols-2 gap-2">
		<button
			v-for="option in options"
			:key="option.value"
			type="button"
			class="rounded-lg border px-3 py-2 text-sm font-medium transition"
			:class="
				option.value === modelValue
					? 'border-primary bg-primary/10 text-primary'
					: 'border-border text-muted-foreground hover:text-foreground'
			"
			:aria-pressed="option.value === modelValue"
			@click="select(option)"
		>
			{{ option.label }}
		</button>
	</div>
</template>