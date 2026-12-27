import type { PluginManifest } from "../types";
import { AIWorkspaceSettingsPanel } from "./AIWorkspaceSettingsPanel";
import { AiAssistantPlugin } from "./AiAssistantPlugin";

let runtime: AiAssistantPlugin | undefined;

export const aiAssistantManifest: PluginManifest = {
	info: {
		id: "ai-assistant",
		name: "AI",
		description:
			"A chat about your notes and cards, card generation, and presets that improve cards. Works with True Recall Pro, your own API key or a local model.",
		features: [
			"Chat that searches your notes and cards",
			"Generate cards from notes and selections",
			"Rewrite, complete, or split existing cards",
			"Nothing is saved until you approve it",
		],
		icon: "sparkles",
		tier: "byok",
	},
	settingsPanel: AIWorkspaceSettingsPanel,
	toolbarButtonIds: ["ask-ai"],
	activate: (ctx) => {
		const plugin = new AiAssistantPlugin(ctx);
		runtime = plugin;
		plugin.activate();
		return () => {
			plugin.deactivate();
			if (runtime === plugin) runtime = undefined;
		};
	},
	sync: () => runtime?.syncPresetCommands(),
};
