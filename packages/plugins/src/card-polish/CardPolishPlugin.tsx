import { ItemView } from "obsidian";

import {
	findCardPolishPreset,
	listCardPolishPresets,
} from "@true-recall/core/ai/workflows/card-polish-builtins";
import { VIEW_TYPE_REVIEW } from "@true-recall/core/constants";

import { polishCard } from "@true-recall/obsidian/features/ai-chat/card-actions";
import { isPluginEnabled } from "@true-recall/obsidian/plugin/plugin-utils";

import type { PluginContext } from "../types";

/** Registers one hotkey-bindable command per Card Polish preset. */
export class CardPolishPlugin {
	constructor(private readonly ctx: PluginContext) {}

	activate(): void {
		this.syncPresetCommands();
	}

	deactivate(): void {
		// Commands gate on live settings; there is nothing else to unbind.
	}

	syncPresetCommands(): void {
		// One command per preset so each can take a hotkey in Obsidian's native
		// settings. The preset is looked up at invocation time so live edits apply,
		// and the command ids are part of the user's hotkey config — never rename.
		const plugin = this.ctx.obsidianPlugin;
		for (const declared of listCardPolishPresets(plugin.settings)) {
			const presetId = declared.id;
			const commandId = `card-polish-${presetId}`;
			if (this.hasCommand(commandId)) continue;
			this.ctx.obsidianPlugin.addCommand({
				id: commandId,
				name: `Polish: ${declared.name}`,
				checkCallback: (checking) => {
					if (!isPluginEnabled(plugin.settings, "card-polish")) {
						return false;
					}
					const activeView = this.ctx.workspace.getActiveViewOfType(ItemView);
					if ((activeView?.getViewType() ?? "") !== VIEW_TYPE_REVIEW) {
						return false;
					}
					const preset = findCardPolishPreset(plugin.settings, presetId);
					if (!preset || preset.disabled) return false;
					const card = plugin.store?.getState().review.getCurrentCard();
					if (!card) return false;
					if (!checking) void polishCard(plugin, card, preset, "under-card");
					return true;
				},
			});
		}
	}

	private hasCommand(id: string): boolean {
		const app = this.ctx.app as unknown as {
			commands?: { commands?: Record<string, unknown> };
		};
		const pluginId = this.ctx.obsidianPlugin.manifest.id;
		return app.commands?.commands?.[`${pluginId}:${id}`] !== undefined;
	}
}
