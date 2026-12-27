/** @jsxImportSource react */
import { Modal } from "obsidian";
import { createRoot, type Root } from "react-dom/client";

import type TrueRecallPlugin from "../../main";
import type { AiChatController } from "./chat-controller";
import { ChatApp } from "./ui/ChatApp";

/**
 * The chat over the flashcard editor. The editor is a window or a modal of its
 * own, so the chat in the sidebar would open behind it.
 */
export class AiChatModal extends Modal {
	private root: Root | null = null;

	constructor(
		private plugin: TrueRecallPlugin,
		private controller: AiChatController,
	) {
		super(plugin.app);
	}

	onOpen(): void {
		this.modalEl.addClass("tr-ai-chat-modal");
		this.contentEl.addClass("tr-ai-chat-host");
		this.root = createRoot(this.contentEl);
		this.root.render(
			<ChatApp plugin={this.plugin} controller={this.controller} />,
		);
	}

	onClose(): void {
		this.root?.unmount();
		this.root = null;
		this.contentEl.empty();
	}
}
