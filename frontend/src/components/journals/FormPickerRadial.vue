<script lang="ts">
import { defineComponent } from "vue";
import type { PropType } from "vue";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
	AnimatePresence,
	Motion,
	MotionDiv,
	POP_HIDDEN,
	POP_VISIBLE,
	FAB_HOVER,
	FAB_PRESS,
	SETTLE_SPRING,
	animatedTransition,
	exitTransition,
} from "@/lib/motion";
import type { Transition } from "@/lib/motion";
import type { FormConfiguration } from "@shared/types";
import type { DailyFormProgress } from "./formSelection";
import FormIcon from "@/components/FormIcon.vue";

// A radial alternative to the form picker sheet, honouring the same registry
// contract. While open, the pressed entry button has already become the
// dismiss control, so this renders only a dimmed backdrop (tap to dismiss)
// and the form options fanned in an arc above that button's corner, each
// showing the form's configured icon.
interface RadialItem {
	key: string;
	dx: number;
	dy: number;
	form: FormConfiguration;
}

const OPTION_SIZE_PX = 48;
// The arc spans the quarter from straight up to straight sideways (toward
// the screen centre), so with two options one sits directly above the
// trigger and the other directly beside it; more options spread evenly
// between those cardinals.
const ARC_START_DEG = 90;
const ARC_SPAN_DEG = 90;
const BASE_RADIUS_PX = 100;

export default defineComponent({
	name: "FormPickerRadial",
	components: {
		AnimatePresence,
		FormIcon,
		Motion,
		MotionDiv,
	},
	props: {
		open: { type: Boolean, default: false },
		entryType: {
			type: String as PropType<"daily" | "quick">,
			required: true,
		},
		forms: {
			type: Array as PropType<FormConfiguration[]>,
			default: () => [],
		},
		// Forms that already have a daily entry today. Only daily forms carry
		// the marker: several quick captures in a day are normal.
		filledFormIds: {
			type: Array as PropType<string[]>,
			default: () => [],
		},
		// Today's filled-field counts per daily form, spoken in the option
		// label so screen readers hear the same progress the sheet shows.
		dailyProgress: {
			type: Object as PropType<Record<string, DailyFormProgress>>,
			default: () => ({}),
		},
	},
	emits: ["update:open", "select"],
	computed: {
		// Half the option button's size, to centre it on its arc slot. A plain
		// module constant is invisible to the template, so it is exposed here.
		optionHalfPx(): number {
			return OPTION_SIZE_PX / 2;
		},
		// The arc fans out of the corner whose entry button opened it: daily
		// from the bottom-left FAB, quick from the bottom-right one.
		mirrored(): boolean {
			return this.entryType === "quick";
		},
		anchorClasses(): string {
			return this.mirrored ? "right-4" : "left-4";
		},
		// One slot per form, spread evenly across the arc. The radius grows
		// past four forms so neighbours keep clear of each other.
		items(): RadialItem[] {
			const radius =
				BASE_RADIUS_PX + Math.max(0, this.forms.length - 4) * 28;
			const slots = this.forms.length;
			const at = (slot: number): { dx: number; dy: number } => {
				const angle =
					slots <= 1
						? 45
						: ARC_START_DEG - slot * (ARC_SPAN_DEG / (slots - 1));
				const radians = (angle * Math.PI) / 180;
				const dx = radius * Math.cos(radians);
				return { dx: this.mirrored ? -dx : dx, dy: -radius * Math.sin(radians) };
			};
			return this.forms.map((form, slot) => ({
				key: form.id,
				form,
				...at(slot),
			}));
		},
		// Options start stacked on the trigger button and spring out along the
		// arc, so they jump outwards from the main button rather than
		// appearing in place. The wrapper stays pinned to the trigger's
		// centre; motion owns x/y on the button itself.
		optionHidden() {
			return { ...POP_HIDDEN, x: 0, y: 0 };
		},
		optionExit() {
			return {
				opacity: 0,
				scale: 0,
				x: 0,
				y: 0,
				transition: exitTransition(),
			};
		},
		backdropExit() {
			return { opacity: 0, transition: exitTransition() };
		},
		whileHover() {
			return FAB_HOVER;
		},
		whilePress() {
			return FAB_PRESS;
		},
	},
	mounted() {
		document.addEventListener("keydown", this.onKeydown);
	},
	beforeUnmount() {
		document.removeEventListener("keydown", this.onKeydown);
	},
	methods: {
			// Per-option target: motion tweens x/y from the stacked origin out
			// to the arc slot. A method (not a computed) because the target
			// depends on the option's offsets.
		optionVisible(item: RadialItem) {
			return { ...POP_VISIBLE, x: item.dx, y: item.dy };
		},
				optionClasses(filled: boolean): string {
			// cn drops the base transition-all in favour of a colour-only
			// transition: a CSS transition on transform/opacity would lag
			// behind motion's per-frame writes and break the pop into stages.
			// The icon is an SVG on the button's own flex centring, the same
			// arrangement as the floating action buttons, so no glyph
			// correction is needed.
			return cn(
				buttonVariants({ variant: "secondary", size: "icon" }),
				"pointer-events-auto transition-colors size-12 rounded-full shadow-lg",
				filled ? "ring-2 ring-primary" : "",
			);
		},
		// The cascade fans out from the trigger, so each option lands slightly
		// after the previous one. Routed through the seam's helper so a
		// disabled-animations user gets an instant swap instead of delays.
		optionTransition(index: number): Transition | undefined {
			return animatedTransition({ ...SETTLE_SPRING, delay: index * 0.04 });
		},
		isFilled(form: FormConfiguration): boolean {
			return (
				this.entryType === "daily" && this.filledFormIds.includes(form.id)
			);
		},
		optionLabel(form: FormConfiguration): string {
			if (!this.isFilled(form)) return form.name;
			const progress = this.dailyProgress[form.id];
			if (!progress) return form.name;
			return `${form.name}, ${progress.filled} filled, ${progress.total - progress.filled} remaining`;
		},
		close() {
			this.$emit("update:open", false);
		},
		onKeydown(event: KeyboardEvent) {
			if (this.open && event.key === "Escape") this.close();
		},
		choose(form: FormConfiguration) {
			this.$emit("select", form);
		},
	},
});
</script>

<template>
	<AnimatePresence>
		<MotionDiv
			v-if="open"
			key="radial-picker"
			class="absolute inset-0 z-30 bg-black/20"
			:initial="{ opacity: 0 }"
			:animate="{ opacity: 1 }"
			:exit="backdropExit"
			@click="close"
		>
			<!-- The same box as the trigger FAB, so the arc grows out of the
			     button that opened it. Plain wrappers carry the offsets because
			     motion owns the transform on the buttons inside. -->
			<div
				class="pointer-events-none absolute bottom-6 m-4 size-16"
				:class="anchorClasses"
			>
								<div
					v-for="(item, index) in items"
					:key="item.key"
					class="absolute top-1/2 left-1/2"
				>
					<Motion
						as="button"
						type="button"
						:class="optionClasses(isFilled(item.form))"
													:style="{
							marginLeft: `${-optionHalfPx}px`,
							marginTop: `${-optionHalfPx}px`,
						}"
							:aria-label="optionLabel(item.form)"
						:title="item.form.name"
						:initial="optionHidden"
						:animate="optionVisible(item)"
						:exit="optionExit"
						:transition="optionTransition(index)"
						:while-hover="whileHover"
						:while-press="whilePress"
													@click.stop="choose(item.form)"
						>
												<FormIcon :icon="item.form.icon" class="size-6" />
					</Motion>
				</div>
			</div>
		</MotionDiv>
	</AnimatePresence>
</template>
