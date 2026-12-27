/**
 * `instanceof` for DOM nodes and events that also works in popout windows.
 * Each window has its own HTMLElement, MouseEvent and so on, so a plain
 * `instanceof` against the main window's class is false for anything that
 * lives in a popout. Obsidian's `instanceOf` compares with the right window.
 */
export function isDomInstance<T>(
	value: unknown,
	type: { new (...args: never[]): T },
): value is T {
	if (value instanceof type) return true;
	const candidate = value as {
		instanceOf?: (type: unknown) => boolean;
	} | null;
	return candidate?.instanceOf?.(type) ?? false;
}
