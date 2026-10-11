<script lang="ts">
import { defineComponent } from "vue";
import { FaceSlightlyFrowning, FaceSlightlySmiling } from "@lucide/vue";
import fieldMixin from "./fieldMixin";
import { moodColor } from "@/lib/moodColor";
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
			// True while a pointer is held down, so movement over any segment
			// updates the value (drag-to-rate).
			dragging: false,
			// True once a drag leaves the segment it started on, so the click
			// event synthesized after a drag does not restore the start value.
			dragged: false,
			// The segment the press began on, used to detect a drag leaving it.
			pressedLevel: 0,
			// True when the press began on the already-selected rating, so the
			// press clears it and the click that follows must not restore it.
			toggledOff: false,
		};
	},
	mounted() {
		// Release may happen outside the bar, so end the drag on window.
		window.addEventListener("pointerup", this.stopDrag);
		window.addEventListener("pointercancel", this.stopDrag);
	},
	beforeUnmount() {
		window.removeEventListener("pointerup", this.stopDrag);
		window.removeEventListener("pointercancel", this.stopDrag);
	},
	computed: {
		// The selected rating, or null when the field is unanswered. A blank
		// value must not fall back to the bottom of the scale: Number() reads an
		// empty string as 0, so an untouched field would otherwise render as if
		// the lowest mood had been picked.
		current(): number | null {
			const value = this.modelValue;
			// Only numbers and numeric strings carry a rating; booleans, null and
			// lists mean the field was never answered or was hand-edited.
			if (typeof value !== "number" && typeof value !== "string") return null;
			if (typeof value === "string" && value.trim() === "") return null;
			const numeric = Number(value);
			if (!Number.isFinite(numeric)) return null;
			return Math.min(Math.max(1, numeric), this.field.max);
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
		clear() {
			this.$emit("update:modelValue", "");
		},
		startDrag(level: number) {
			// Read-only bars render the same gradient, so the press that would
			// start a drag has to be refused rather than trusted to the
			// disabled buttons alone.
			if (this.readonly) return;
			this.dragging = true;
			this.dragged = false;
			this.toggledOff = this.current === level;
			this.pressedLevel = level;
			// Pressing the selected rating again clears the answer.
			if (this.toggledOff) this.clear();
			else this.select(level);
		},
		// While dragging, sliding over a segment selects it without a click.
		// Touch pointers capture to the segment the press started on, so enter
		// events never fire mid-drag; hit-test the coordinates instead, which
		// covers mouse and touch the same way.
		dragTo(event: PointerEvent) {
			if (!this.dragging) return;
			const segment = document
				.elementFromPoint(event.clientX, event.clientY)
				?.closest("[data-mood-level]");
			const level = Number(segment?.getAttribute("data-mood-level"));
			if (!level) return;
			if (level !== this.pressedLevel) {
				this.dragged = true;
				// Sliding off the pressed rating is a new selection, not a
				// toggle, so a cleared answer must not swallow the next click.
				this.toggledOff = false;
			} else if (this.toggledOff) {
				// A touch press that toggled the rating off still jitters over
				// the same segment; selecting again would undo the tap.
				return;
			}
			this.select(level);
		},
		// Keyboard activation and plain taps arrive as a click; ignore the one
		// that follows a drag so it does not undo the dragged value.
		onClick(level: number, event: MouseEvent) {
			if (this.dragged) {
				this.dragged = false;
				return;
			}
			// A press that cleared the rating already did the work; the click
			// synthesized on release must not put it back.
			if (this.toggledOff) {
				this.toggledOff = false;
				return;
			}
			// Keyboard activation has no prior press, so toggle here: activating
			// the selected rating clears the answer.
			if (event.detail === 0 && this.current === level) {
				this.clear();
				return;
			}
			this.select(level);
		},
		stopDrag() {
			this.dragging = false;
		},
		// Each level's fill along the theme's two-segment mood scale.
		buttonStyle(level: number): Record<string, string> {
			return { backgroundColor: moodColor(level, this.field.max) };
		},
	},
});
</script>

<template>
	<div
		:id="id"
		class="flex w-full select-none rounded-lg"
		:class="{ 'touch-none': !readonly }"
		@pointermove="dragTo"
	>
		<!-- An unanswered field shows no bar at all: the buttons exist to be
		     pressed, so a faded full bar would read as disabled rather than
		     empty. -->
		<p v-if="readonly && current === null" class="text-sm text-foreground">—</p>
		<template v-else>
			<button
				v-for="level in levels"
				:key="level"
				type="button"
				:data-mood-level="level"
				:disabled="readonly"
				class="flex h-9 flex-1 items-center justify-center text-sm font-medium text-black/80 transition-all disabled:pointer-events-none"
				:class="{
					'rounded-l-lg': level === 1,
					'rounded-r-lg': level === field.max,
					'relative z-10 scale-125 rounded-md shadow-lg shadow-black/25':
						current === level,
					// Without a hover or focus affordance a read-only bar looks
					// editable, so the levels that are not the current rating are
					// desaturated and faded to read as unavailable.
					'grayscale opacity-40': readonly && current !== level,
					'hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring':
						!readonly,
					'cursor-pointer': !readonly,
				}"
				:style="buttonStyle(level)"
				:aria-label="
					readonly
						? `Mood ${level} of ${field.max}${current === level ? ', current' : ''}`
						: `Rate mood ${level} of ${field.max}`
				"
				:aria-pressed="readonly ? undefined : current === level"
				@pointerdown="startDrag(level)"
				@click="onClick(level, $event)"
			>
				<FaceSlightlyFrowning v-if="level === 1" class="size-6" />
				<FaceSlightlySmiling v-else-if="level === field.max" class="size-6" />
			</button>
		</template>
	</div>
</template>
