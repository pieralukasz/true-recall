import { ItemView } from "obsidian";

import { VIEW_TYPE_REVIEW } from "@true-recall/core/constants";

import { runQuickAction } from "@true-recall/obsidian/features/ai-chat/card-actions";
import { isPluginEnabled } from "@true-recall/obsidian/plugin/plugin-utils";

import type { PluginContext } from "../types";

export class AiAssistantPlugin {
	constructor(private ctx: PluginContext) {}

	activate(): void {
		this.syncPresetCommands();
	}

	deactivate(): void {
		// Commands gate on live settings; there is nothing to unbind.
	}

	/** One hotkey-bindable command per chip, active in the review view. The
	 * command ids are part of the user's hotkey config — never rename them. */
	syncPresetCommands(): void {
		const plugin = this.ctx.obsidianPlugin;
		for (const declared of plugin.settings.assistantPresets ?? []) {
			const presetId = declared.id;
			const commandId = `ai-assistant-${presetId}`;
			if (this.hasCommand(commandId)) continue;
			this.ctx.obsidianPlugin.addCommand({
				id: commandId,
				name: `Ask AI: ${declared.name}`,
				checkCallback: (checking) => {
					if (!isPluginEnabled(plugin.settings, "ai-assistant")) {
						return false;
					}
					const activeView = this.ctx.workspace.getActiveViewOfType(ItemView);
					if ((activeView?.getViewType() ?? "") !== VIEW_TYPE_REVIEW) {
						return false;
					}
					const preset = (plugin.settings.assistantPresets ?? []).find(
						(p) => p.id === presetId,
					);
					if (!preset) return false;
					const card = plugin.store?.getState().review.getCurrentCard();
					if (!card) return false;
					if (!checking) runQuickAction(plugin, card, preset);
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
