import type { Component } from "vue";
import {
	BedDouble,
	BookOpen,
	Brain,
	Briefcase,
	Camera,
	Cat,
	Coffee,
	Dog,
	Droplets,
	Dumbbell,
	Flame,
	Flower2,
	Footprints,
	GraduationCap,
	Headphones,
	Heart,
	Leaf,
	Moon,
	MoonStar,
	Music,
	NotebookPen,
	Palette,
	Pill,
	Plane,
	Salad,
	Sparkles,
	Sun,
	Sunrise,
	Target,
	Trophy,
	UtensilsCrossed,
	Wallet,
	Zap,
	Star,
} from "@lucide/vue";

// One curated entry in the form icon picker. The key is what the form config
// stores; the label names it for tooltips and assistive tech.
export interface FormIconEntry {
	key: string;
	label: string;
	component: Component;
}

// The icon for forms that predate icons, or that name an unknown key.
export const DEFAULT_FORM_ICON = "notebook-pen";

// The picker's whole selection, in display order. Curated rather than the full
// Lucide set so the grid stays scannable and every icon reads at small sizes.
export const FORM_ICONS: FormIconEntry[] = [
	{ key: "sunrise", label: "Sunrise", component: Sunrise },
	{ key: "sun", label: "Sun", component: Sun },
	{ key: "moon", label: "Moon", component: Moon },
	{ key: "moon-star", label: "Moon and star", component: MoonStar },
	{ key: "star", label: "Star", component: Star },
	{ key: "zap", label: "Zap", component: Zap },
	{ key: "sparkles", label: "Sparkles", component: Sparkles },
	{ key: "heart", label: "Heart", component: Heart },
	{ key: "pill", label: "Medication", component: Pill },
	{ key: "coffee", label: "Coffee", component: Coffee },
	{ key: "salad", label: "Salad", component: Salad },
	{ key: "utensils-crossed", label: "Meal", component: UtensilsCrossed },
	{ key: "droplets", label: "Water", component: Droplets },
	{ key: "dumbbell", label: "Workout", component: Dumbbell },
	{ key: "footprints", label: "Walk", component: Footprints },
	{ key: "brain", label: "Mind", component: Brain },
	{ key: "book-open", label: "Reading", component: BookOpen },
	{ key: "notebook-pen", label: "Journal", component: NotebookPen },
	{ key: "briefcase", label: "Work", component: Briefcase },
	{ key: "palette", label: "Art", component: Palette },
	{ key: "music", label: "Music", component: Music },
	{ key: "headphones", label: "Headphones", component: Headphones },
	{ key: "camera", label: "Camera", component: Camera },
	{ key: "plane", label: "Travel", component: Plane },
	{ key: "leaf", label: "Nature", component: Leaf },
	{ key: "flame", label: "Flame", component: Flame },
	{ key: "target", label: "Goals", component: Target },
	{ key: "trophy", label: "Trophy", component: Trophy },
	{ key: "bed-double", label: "Sleep", component: BedDouble },
	{ key: "dog", label: "Dog", component: Dog },
	{ key: "cat", label: "Cat", component: Cat },
	{ key: "flower-2", label: "Garden", component: Flower2 },
	{ key: "graduation-cap", label: "Study", component: GraduationCap },
	{ key: "wallet", label: "Wallet", component: Wallet },
];

// The registry entry for a stored key, falling back to the default entry when
// the key is missing or unknown. The list always holds the default, so the
// last lookup only covers a registry edited down to nothing.
export function resolveFormIconEntry(icon: string | undefined): FormIconEntry {
	return (
		FORM_ICONS.find((entry) => entry.key === icon) ??
		FORM_ICONS.find((entry) => entry.key === DEFAULT_FORM_ICON) ??
		FORM_ICONS[0]
	);
}

// The rendered icon for a stored key, falling back to the default when the
// key is missing or unknown.
export function resolveFormIcon(icon: string | undefined): Component {
	return resolveFormIconEntry(icon).component;
}
