// Blend a mood rating along the theme's two-segment scale: bad at the bottom,
// neutral at the midpoint, good at the top. color-mix keeps the result tuned to
// the active theme's tokens, so every theme shades its moods from the same
// formula.
export function moodColor(value: number, max: number): string {
	if (max <= 1) return "var(--neutral)";
	const t = (value - 1) / (max - 1);
	const p = Math.round((t <= 0.5 ? t : t - 0.5) * 200);
	const [first, second] =
		t <= 0.5
			? (["var(--neutral)", "var(--bad)"] as const)
			: (["var(--good)", "var(--neutral)"] as const);
	return `color-mix(in oklch, ${first} ${p}%, ${second} ${100 - p}%)`;
}
