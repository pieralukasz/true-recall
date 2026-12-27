import { useEffect, useState } from "preact/hooks";

import { Clickable } from "@true-recall/obsidian/components";
import { usePanelStore } from "@true-recall/obsidian/features/library/ui/panel/hooks/usePanelStore";
import { usePlugin } from "@true-recall/obsidian/preact";

/** "2 proposals waiting" for the active note, opening the AI chat that holds them. */
export function PanelAiStrip() {
	const plugin = usePlugin();
	const { currentFile } = usePanelStore();
	const controller = plugin.aiChat;
	const [, setVersion] = useState(0);
	useEffect(
		() => controller?.subscribe(() => setVersion((v) => v + 1)),
		[controller],
	);
	if (!controller || !currentFile) return null;
	const { count, chatId } = controller.pendingForNote(currentFile.path);
	if (count === 0 || !chatId) return null;

	return (
		<Clickable
			class="ep:mx-2 ep:mt-2 ep:flex ep:items-center ep:gap-2 ep:px-2 ep:py-1.5 ep:rounded-md ep:border ep:border-obs-border ep:bg-surface-raised ep:shrink-0"
			aria-label="Open the AI chat with these proposals"
			onClick={() => void controller.continueInChat(chatId)}
		>
			<span aria-hidden="true">✨</span>
			<span class="ep:flex-1 ep:text-ui-smaller ep:text-obs-normal">
				{count} AI proposal{count === 1 ? "" : "s"} waiting
			</span>
			<span class="ep:text-ui-smaller ep:text-obs-accent">Open →</span>
		</Clickable>
	);
}
