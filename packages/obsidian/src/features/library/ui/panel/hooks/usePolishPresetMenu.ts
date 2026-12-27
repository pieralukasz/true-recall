import { Menu } from "obsidian";
import { useCallback, useRef } from "preact/hooks";

import {
	describePolishRunMode,
	runnableCardPolishPresets,
} from "@true-recall/obsidian/features/library/ui/panel/utils/card-polish.utils";
import { usePlugin } from "@true-recall/obsidian/preact";

import { useSelectionActions } from "./useSelectionActions";

/** One preset menu for every bulk "Polish with AI" entry point (selection
 * toolbar icon, actions-bar More… item), so they cannot drift apart. */
export function usePolishPresetMenu() {
	const plugin = usePlugin();
	const actions = useSelectionActions();
	const presets = runnableCardPolishPresets(plugin.settings);
	const presetsRef = useRef(presets);
	const actionsRef = useRef(actions);
	presetsRef.current = presets;
	actionsRef.current = actions;

	const openPolishMenu = useCallback((event: MouseEvent) => {
		const menu = new Menu();
		for (const preset of presetsRef.current) {
			menu.addItem((item) =>
				item
					.setTitle(`${preset.name} (${describePolishRunMode(preset)})`)
					.setIcon("wand")
					.onClick(() => void actionsRef.current.handlePolishSelected(preset)),
			);
		}
		menu.showAtMouseEvent(event);
	}, []);

	return { hasPolishPresets: presets.length > 0, openPolishMenu };
}
