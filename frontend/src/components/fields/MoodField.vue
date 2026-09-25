<script lang="ts">
import { defineComponent } from "vue";
import { FaceSlightlyFrowning, FaceSlightlySmiling } from "@lucide/vue";
import fieldMixin from "./fieldMixin";
import type { MoodFieldConfiguration } from "@shared/types";

export default defineComponent({
	name: "MoodField",
	components: { FaceSlightlyFrowning, FaceSlightlySmiling },
	mixins: [fieldMixin],
	props: {
		field: {
			type: Object as () => MoodFieldConfiguration,
			required: true,
		},
	},
	data() {
		return {
			// True while the pointer button is held, so mouseenter on any
			// segment updates the value (drag-to-rate).
			dragging: false,
		};
	},
	mounted() {
		// Release may happen outside the bar, so end the drag on window.
		window.addEventListener("mouseup", this.stopDrag);
	},
	beforeUnmount() {
		window.removeEventListener("mouseup", this.stopDrag);
	},
	computed: {
		// Normalize the stored (string) value into the rating scale's range.
		current(): number {
			const value = Number(this.modelValue);
			if (!Number.isFinite(value)) return 1;
			return Math.min(Math.max(1, value), this.field.max);
		},
		// One button per rating step, worst (1) to best (max).
		levels(): number[] {
			return Array.from({ length: this.field.max }, (_, i) => i + 1);
		},
	},
	methods: {
		select(level: number) {
			this.$emit("update:modelValue", level);
		},
		startDrag(level: number) {
			this.dragging = true;
			this.select(level);
		},
		// While dragging, sliding over a segment selects it without a click.
		dragTo(level: number) {
			if (this.dragging) this.select(level);
		},
		stopDrag() {
			this.dragging = false;
		},
		// Blend each level along the theme's two-segment scale: bad at the
		// bottom, neutral at the midpoint, good at the top. color-mix keeps
		// the gradient tuned to the active theme's tokens.
		buttonStyle(level: number): Record<string, string> {
			if (this.field.max <= 1) {
				return { backgroundColor: "var(--neutral)" };
			}
			const t = (level - 1) / (this.field.max - 1);
			const p = Math.round((t <= 0.5 ? t : t - 0.5) * 200);
			const [first, second] =
				t <= 0.5
					? (["var(--neutral)", "var(--bad)"] as const)
					: (["var(--good)", "var(--neutral)"] as const);
			return {
				backgroundColor: `color-mix(in oklch, ${first} ${p}%, ${second} ${100 - p}%)`,
			};
		},
	},
});
</script>

<template>
	<p v-if="readonly" class="w-52 text-sm text-foreground">
		{{ current }} / {{ field.max }}
	</p>
	<div v-else :id="id" class="flex w-full select-none rounded-lg">
		<button
			v-for="level in levels"
			:key="level"
			type="button"
			class="flex h-9 flex-1 items-center justify-center text-sm font-medium text-black/80 transition-all hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
			:class="{
				'rounded-l-lg': level === 1,
				'rounded-r-lg': level === field.max,
				'relative z-10 scale-125 rounded-md shadow-lg shadow-black/25':
					current === level,
			}"
			:style="buttonStyle(level)"
			:aria-label="`Rate mood ${level} of ${field.max}`"
			:aria-pressed="current === level"
			@mousedown="startDrag(level)"
			@mouseenter="dragTo(level)"
			@click="select(level)"
		>
			<FaceSlightlyFrowning v-if="level === 1" class="size-6" />
			<FaceSlightlySmiling v-else-if="level === field.max" class="size-6" />
		</button>
	</div>
</template>