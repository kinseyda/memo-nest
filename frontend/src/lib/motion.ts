import {
	AnimatePresence,
	LayoutGroup,
	Motion,
	MotionConfig,
	motion,
	type MotionProps,
	type TargetAndTransition,
	type Transition,
} from "motion-v";
import { useAnimationsStore } from "@/stores/animations";

// Central seam for motion-v so app components never import it directly.
// motion-v's full entry statically bundles the feature engine, so the app uses
// the full `motion` namespace (which animates without a LazyMotion provider)
// rather than the lazy `m` components. The named bindings below give templates
// PascalCase references, which the vue/component-name-in-template-casing rule
// requires.
export { AnimatePresence, LayoutGroup, Motion, MotionConfig };
export type { MotionProps, Transition };

// Mild spring used for content that enters or relaxes into place; also the
// MotionConfig default so components that omit `:transition` share one feel.
export const DEFAULT_TRANSITION: Transition = {
	type: "spring",
	stiffness: 200,
	damping: 20,
};

// Spring for scaling a surface that paints a box-shadow. A box-shadow scales
// with the transform, so an overshooting spring (the default does) visibly
// enlarges the shadow past its resting size mid-animation. Damping at or above
// 2*sqrt(stiffness) settles without overshoot, so the shadow never grows beyond
// where it lands.
export const SETTLE_SPRING: Transition = {
	type: "spring",
	stiffness: 200,
	damping: 30,
};

// Snappier spring for press feedback, where a slow settle feels mushy.
export const PRESS_SPRING: Transition = {
	type: "spring",
	stiffness: 600,
	damping: 32,
};

// Exit fades run at double the entrance speed so a surface clears out before
// the next one arrives. A spring's frequency scales with the square root of its
// stiffness, so quadrupling stiffness (200 -> 800) and doubling damping (20 ->
// 40) doubles that frequency - halving the settle time - while keeping the
// entrance's damping ratio. The exit is therefore the same shape as the
// entrance, just twice as quick.
export const EXIT_TRANSITION: Transition = {
	type: "spring",
	stiffness: 1200,
	damping: 60,
};

// Zero-duration transition that lands every value on its target at once. The
// root MotionConfig swaps to it while the user has animations disabled; because
// components omit their own transitions and inherit the root default, this
// collapses every animation (including opacity) to a single instant frame.
export const INSTANT_TRANSITION: Transition = { duration: 0 };

// Shared entrance choreography: a short rise paired with a fade, applied via
// `:initial`/`:animate` on cards and panels that appear on mount. Exit sites
// reuse the hidden pose so leaving reverses arriving, pairing it with the
// faster EXIT_TRANSITION. Typed as a target (not the wider label union) so the
// constants are plain objects an exit site can spread a transition onto, while
// still being valid for `initial`, `animate` and `exit`.
type Pose = TargetAndTransition;
export const HIDDEN: Pose = { opacity: 0, y: 8 };
export const VISIBLE: Pose = { opacity: 1, y: 0 };

// Press feedback for a selectable surface (a card, an entry tile, a theme
// swatch): a slight compress on the springier press spring, so it keeps up with
// the finger. Shared so every selectable surface compresses by the same amount
// instead of each picking its own.
export const SELECT_PRESS: TargetAndTransition = {
	scale: 0.97,
	transition: PRESS_SPRING,
};

// Hover grow for a selectable surface, matching the floating action button's
// hover scale. Carries its own transition so the entrance transition on the
// tile (whose stagger delay grows with the item's index) does not delay the
// hover response.
export const SELECT_HOVER: TargetAndTransition = {
	scale: 1.06,
	transition: SETTLE_SPRING,
};

// How much a selected theme swatch grows while it is the active choice.
export const SWATCH_SELECTED_SCALE = 1.03;

// How much the active nav item's icon grows in the sidebar and the dock.
export const NAV_ACTIVE_SCALE = 1.15;

// The floating action button's hover grow and press compress. It compresses
// further than a selection because the whole round button moves, and grows on
// hover in place of the selection surfaces' border highlight.
export const FAB_HOVER: TargetAndTransition = { scale: 1.06 };
export const FAB_PRESS: TargetAndTransition = {
	scale: 0.92,
	transition: PRESS_SPRING,
};

// The floating action button's entrance: a scale pop in place, fading in while
// growing from nothing, rather than the shared rise.
export const POP_HIDDEN: Pose = { opacity: 0, scale: 0 };
export const POP_VISIBLE: Pose = { opacity: 1, scale: 1 };

// The sync-status dot's pulse while a transfer is in flight. A looping tween,
// so it is withheld while animations are disabled rather than snapped.
export const SYNC_PULSE: TargetAndTransition = { scale: [1, 1.6, 1] };
export const SYNC_PULSE_TRANSITION: Transition = {
	repeat: Infinity,
	duration: 1,
	ease: "easeInOut",
};

// The segmented toggle's highlight starts transparent so it does not flash at
// the wrong place before its first measurement.
export const THUMB_HIDDEN: Pose = { opacity: 0 };

// The stagger's base delay, in milliseconds, and the base of the logarithm that
// shapes the curve. An item's delay grows with the logarithm of its position,
// so each step adds less than the one before and the cascade eases out toward
// the end. Shared by every list and grid so their items cascade at the same
// rhythm.
export const STAGGER_BASE_DELAY_MS = 100;
export const STAGGER_LOG_BASE = 3;

// Transition for the item at `stepIndex` in a stagger sequence (0-based). An
// explicit `:transition` on a Motion bypasses the root MotionConfig's
// reduced-motion snapping (only positional keys get snapped), so this returns
// undefined while animations are disabled; the root INSTANT_TRANSITION then
// collapses the whole entrance to a single frame instead of a drift of fading
// items.
export function staggerTransition(stepIndex: number): Transition | undefined {
	if (useAnimationsStore().disabled) return undefined;
	const steps = Math.max(stepIndex, 0);
	const delayMs =
		STAGGER_BASE_DELAY_MS *
		(Math.log(steps + 1) / Math.log(STAGGER_LOG_BASE));
	return { ...DEFAULT_TRANSITION, delay: delayMs / 1000 };
}

// The given transition, or undefined while animations are disabled. An explicit
// transition overrides the root MotionConfig default, and reduced-motion snaps
// only positional keys, so an explicit spring would still tween opacity; with
// `AnimatePresence mode="wait"` that tween holds the next screen back until the
// leaving element finishes. Returning undefined lets the component inherit the
// root INSTANT_TRANSITION instead, so it snaps out with the rest of the app.
export function animatedTransition(
	transition: Transition,
): Transition | undefined {
	return useAnimationsStore().disabled ? undefined : transition;
}

// The exit transition, or undefined while animations are disabled so a leaving
// surface snaps out with the rest of the app.
export function exitTransition(): Transition | undefined {
	return animatedTransition(EXIT_TRANSITION);
}

export const MotionDiv = motion.div;
export const MotionLi = motion.li;
export const MotionArticle = motion.article;
export const MotionSection = motion.section;
export const MotionSpan = motion.span;
export const MotionP = motion.p;
export const MotionUl = motion.ul;
export const MotionButton = motion.button;
export const MotionA = motion.a;
export const MotionNav = motion.nav;
export const MotionHeader = motion.header;
