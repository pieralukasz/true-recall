import type { Menu } from "obsidian";

import { isDomInstance } from "./dom";

/** At the pointer, or under the element when it was opened with the keyboard. */
export function showMenuAt(
	menu: Menu,
	event: MouseEvent | KeyboardEvent,
): void {
	if (isDomInstance(event, MouseEvent)) {
		menu.showAtMouseEvent(event);
		return;
	}
	const rect = (event.target as HTMLElement).getBoundingClientRect();
	menu.showAtPosition({ x: rect.left, y: rect.bottom });
}
