// Tile presentation for a list-row entry, shared by the grid and calendar
// views so both surfaces shade the same signal the same way. The tile carries
// no text; an entry with a signal gets its colour, everything else falls back
// to the theme's muted surface. The colour rides as a custom property so the
// rest and hover states share one value.
import { moodColor } from "@/lib/moodColor";
import type { DayRecordListItem } from "@shared/types";

export function entryTileStyle(entry: DayRecordListItem): Record<string, string> {
	if (entry.signal === null) return {};
	return { "--tile-bg": moodColor(entry.signal.value, entry.signal.max) };
}

// The tile keeps its shade on hover, so the ghost variant's solid accent hover
// is replaced by the tile's own colour; the hover cue is the scale grow on the
// wrapper instead.
export function entryTileBackgroundClass(entry: DayRecordListItem): string {
	return entry.signal === null
		? "bg-muted/40 hover:bg-muted/40 dark:hover:bg-muted/40"
		: "bg-(--tile-bg) hover:bg-(--tile-bg) dark:hover:bg-(--tile-bg)";
}

// The colour alone is not announced by a screen reader, so the signal reading
// is carried in the label.
export function entryTileLabel(entry: DayRecordListItem): string {
	const parts = [entry.date];
	if (entry.dailyCount > 0) {
		parts.push(
			`${entry.dailyCount} daily ${entry.dailyCount === 1 ? "entry" : "entries"}`,
		);
	}
	if (entry.quickCount > 0) {
		parts.push(
			`${entry.quickCount} quick ${entry.quickCount === 1 ? "entry" : "entries"}`,
		);
	}
	if (entry.signal !== null) {
		parts.push(`${entry.signal.value} of ${entry.signal.max}`);
	}
	return parts.join(", ");
}
