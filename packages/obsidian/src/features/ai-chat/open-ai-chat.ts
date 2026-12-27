import { VIEW_TYPE_AI_CHAT } from "@true-recall/core/constants";

import type TrueRecallPlugin from "../../main";
import { isPluginEnabled } from "../../plugin/plugin-utils";
import { notify } from "../../services/notification.service";
import type { StartChatOptions } from "./chat-controller";

/** On with any AI provider (Pro, the user's own key or a local model), unless switched off. */
export function isAiChatAvailable(plugin: TrueRecallPlugin): boolean {
	return isPluginEnabled(plugin.settings, "ai-assistant");
}

/** Shows the chat view in the right sidebar (full screen on phones). */
export async function revealAiChat(plugin: TrueRecallPlugin): Promise<void> {
	const { workspace } = plugin.app;
	const existing = workspace.getLeavesOfType(VIEW_TYPE_AI_CHAT)[0];
	const leaf = existing ?? workspace.getRightLeaf(false);
	if (!leaf) return;
	if (!existing) {
		await leaf.setViewState({ type: VIEW_TYPE_AI_CHAT, active: true });
	}
	await workspace.revealLeaf(leaf);
}

/** Opens the chat, optionally starting a conversation with context. */
export async function openAiChat(
	plugin: TrueRecallPlugin,
	options?: StartChatOptions,
): Promise<void> {
	if (!isAiChatAvailable(plugin)) {
		notify().aiNotConfigured();
		return;
	}
	const controller = plugin.aiChat;
	if (!controller) return;
	if (options) {
		await controller.start(options);
		return;
	}
	await revealAiChat(plugin);
}
