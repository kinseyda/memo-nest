<script lang="ts">
import { defineComponent } from "vue";
import { DEFAULT_TRANSITION, Motion, SLIDE_SPRING } from "@/lib/motion";
import type { Transition } from "@/lib/motion";
import { useAnimationsStore } from "@/stores/animations";

export interface SegmentedToggleOption {
	value: string;
	label: string;
}

// A two-button picker (e.g. "Via email" / "Recovery code", or an editor's
// "Write" / "Preview"). A sliding highlight marks the active option instead of
// styling the button itself, so switching modes reads as one control moving
// rather than two buttons repainting. `compact` shrinks it to a
// toolbar-sized control for use inside a form field, where the full-width
// default would dominate. `filled` draws the highlight as a solid primary
// pill inside a bordered track, matching the sign-in view's full-width tab
// select.
export default defineComponent({
	name: "SegmentedToggle",
	components: { Motion },
	props: {
		modelValue: { type: String, required: true },
		options: {
			type: Array as () => SegmentedToggleOption[],
			required: true,
		},
		compact: { type: Boolean, default: false },
		variant: {
			type: String as () => "tinted" | "filled",
			default: "tinted",
		},
		disabled: { type: Boolean, default: false },
	},
	emits: ["update:modelValue"],
	data() {
		return {
			// The measured box of the active option, in the track's coordinate
			// space. The highlight animates between these as the selection moves.
			thumb: { x: 0, y: 0, width: 0, height: 0 },
			// Kept false until the first measurement so the highlight never
			// flashes at the wrong place while the layout settles.
			thumbReady: false,
		};
	},
	computed: {
		// The options always sit on one row: the default spans the available
		// width in equal columns, while the compact form keeps the row only as
		// wide as the buttons need (grid-flow-col places them in a single row
		// without forcing a column count, so a third option would still fit).
		groupClass(): string {
			const layout = this.compact
				? "inline-grid w-auto grid-flow-col"
				: "grid grid-cols-2";
			return this.variant === "filled"
				? `${layout} relative gap-1 rounded-lg border border-border bg-muted/30 p-1`
				: `${layout} relative gap-2`;
		},
		thumbClass(): string {
			return this.variant === "filled"
				? "pointer-events-none absolute top-0 left-0 rounded-md bg-primary"
				: "pointer-events-none absolute top-0 left-0 rounded-lg border border-primary bg-primary/10";
		},
		buttonClass(): string {
			const size = this.compact ? "px-2.5 py-1 text-xs" : "px-3 py-2 text-sm";
			const shape =
				this.variant === "filled"
					? "rounded-md"
					: "rounded-lg border border-transparent";
			return `relative cursor-pointer font-medium disabled:cursor-not-allowed ${shape} ${size}`;
		},
		activeClass(): string {
			return this.variant === "filled"
				? "text-primary-foreground"
				: "text-primary";
		},
		thumbPose() {
			return {
				x: this.thumb.x,
				y: this.thumb.y,
				width: this.thumb.width,
				height: this.thumb.height,
				opacity: 1,
				scale: 1,
			};
		},
		// The highlight mounts only once measured, so its entrance starts from
		// its own measured box growing from the centre. Animating the geometry
		// from an empty box would grow it out of the track's top-left corner
		// before it has been placed.
		thumbInitial() {
			return { ...this.thumbPose, opacity: 0, scale: 0.9 };
		},
		// Only the slide between tabs is quickened; the entrance keeps the shared
		// default spring. Undefined while animations are disabled so every value
		// inherits the root zero-duration transition and snaps.
		thumbTransition(): Transition | undefined {
			if (useAnimationsStore().disabled) return undefined;
			return {
				x: SLIDE_SPRING,
				y: SLIDE_SPRING,
				width: SLIDE_SPRING,
				height: SLIDE_SPRING,
				opacity: DEFAULT_TRANSITION,
				scale: DEFAULT_TRANSITION,
			};
		},
	},
	watch: {
		modelValue() {
			this.$nextTick(this.measure);
		},
	},
	mounted() {
		this.$nextTick(this.measure);
		// Fonts can finish loading after mount and shift the labels, so the
		// highlight is re-measured once font loading settles.
		document.fonts?.ready.then(this.measure);
		window.addEventListener("resize", this.measure);
	},
	beforeUnmount() {
		window.removeEventListener("resize", this.measure);
	},
	methods: {
		// Measures the active button's box relative to the track so the
		// highlight can animate to it. A hidden track (the editor's rail below
		// its breakpoint, a closed container) has no box to measure, so the last
		// one is kept: measuring a zero box there is what made the highlight
		// grow in from the track's top-left corner once the toggle reappeared.
		measure() {
			const track = this.$refs.track as HTMLElement | null;
			if (!track) return;
			if (track.offsetWidth === 0 || track.offsetHeight === 0) return;
			const index = this.options.findIndex((o) => o.value === this.modelValue);
			const target = track.querySelectorAll("button")[index] as
				HTMLElement | undefined;
			if (!target) return;
			this.thumb = {
				x: target.offsetLeft,
				y: target.offsetTop,
				width: target.offsetWidth,
				height: target.offsetHeight,
			};
			this.thumbReady = true;
		},
		select(option: SegmentedToggleOption) {
			if (this.disabled) return;
			if (option.value !== this.modelValue) {
				this.$emit("update:modelValue", option.value);
			}
		},
	},
});
</script>

<template>
	<div>
		<div ref="track" class="relative" :class="groupClass">
			<Motion
				v-if="thumbReady"
				:class="thumbClass"
				:initial="thumbInitial"
				:animate="thumbPose"
				:transition="thumbTransition"
			/>
			<button
				v-for="option in options"
				:key="option.value"
				type="button"
				:class="[
					buttonClass,
					option.value === modelValue
						? activeClass
						: 'text-muted-foreground hover:text-foreground',
				]"
				:aria-pressed="option.value === modelValue"
				:disabled="disabled"
				@click="select(option)"
			>
				{{ option.label }}
			</button>
		</div>
	</div>
</template>
