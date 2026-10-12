<script lang="ts">
import { defineComponent } from "vue";
import { Motion, THUMB_HIDDEN } from "@/lib/motion";

export interface SegmentedToggleOption {
	value: string;
	label: string;
}

// A two-button picker (e.g. "Via email" / "Recovery code", or an editor's
// "Write" / "Preview"). A sliding highlight marks the active option instead of
// styling the button itself, so switching modes reads as one control moving
// rather than two buttons repainting. `compact` shrinks it to a
// toolbar-sized control for use inside a form field, where the full-width
// default would dominate.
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
			return this.compact
				? "inline-grid w-auto grid-flow-col"
				: "grid grid-cols-2";
		},
		buttonClass(): string {
			return this.compact ? "px-2.5 py-1 text-xs" : "px-3 py-2 text-sm";
		},
		thumbPose() {
			return {
				x: this.thumb.x,
				y: this.thumb.y,
				width: this.thumb.width,
				height: this.thumb.height,
				opacity: this.thumbReady ? 1 : 0,
			};
		},
		thumbHidden() {
			return THUMB_HIDDEN;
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
		// highlight can animate to it.
		measure() {
			const track = this.$refs.track as HTMLElement | null;
			if (!track) return;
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
			if (option.value !== this.modelValue) {
				this.$emit("update:modelValue", option.value);
			}
		},
	},
});
</script>

<template>
	<div>
		<div ref="track" class="relative gap-2" :class="groupClass">
			<Motion
				class="pointer-events-none absolute top-0 left-0 rounded-lg border border-primary bg-primary/10"
				:initial="thumbHidden"
				:animate="thumbPose"
			/>
			<button
				v-for="option in options"
				:key="option.value"
				type="button"
				class="relative cursor-pointer rounded-lg border border-transparent font-medium"
				:class="[
					buttonClass,
					option.value === modelValue
						? 'text-primary'
						: 'text-muted-foreground hover:text-foreground',
				]"
				:aria-pressed="option.value === modelValue"
				@click="select(option)"
			>
				{{ option.label }}
			</button>
		</div>
	</div>
</template>
