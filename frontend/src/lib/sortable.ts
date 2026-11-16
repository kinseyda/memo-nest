// Reordering helpers for the configurator's lists. A pointer drag (sortablejs)
// and a keyboard move both land here, so a list has one definition of "move
// this item to that position".

export interface SortMove {
	from: number;
	to: number;
}

// Moves the item at `from` to `to` in place: the configurator edits the form's
// own arrays, so the list a caller passes is the list that changes. Returns
// false when the move would land outside the list.
export function moveItem<T>(items: T[], from: number, to: number): boolean {
	if (from === to) return false;
	if (from < 0 || from >= items.length) return false;
	if (to < 0 || to >= items.length) return false;
	const moved = items.splice(from, 1)[0];
	items.splice(to, 0, moved);
	return true;
}

// What a list's live region announces after a move, so a screen-reader user
// gets the new position without seeing the list reorder.
export function reorderStatus(
	noun: string,
	label: string,
	index: number,
	total: number,
): string {
	const name = label.trim();
	const subject = name ? `${noun} "${name}"` : `untitled ${noun}`;
	return `Moved ${subject} to position ${index + 1} of ${total}.`;
}
