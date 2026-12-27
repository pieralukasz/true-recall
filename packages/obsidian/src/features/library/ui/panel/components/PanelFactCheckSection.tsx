import type { FSRSFlashcardItem } from "@true-recall/core/types/fsrs/card.types";

import { ActionButton } from "@true-recall/obsidian/components";
import { factCheckCard } from "@true-recall/obsidian/features/ai-chat/card-actions";
import { isFactCheckAvailable } from "@true-recall/obsidian/features/ai-chat/engine/chat-model";
import { usePlugin } from "@true-recall/obsidian/preact";

/** One-click fact check from the card detail view; the verdict opens in the AI chat. */
export function PanelFactCheckSection({ card }: { card: FSRSFlashcardItem }) {
	const plugin = usePlugin();
	if (!isFactCheckAvailable(plugin.settings)) return null;

	const run = () => factCheckCard(plugin, card, "chat");

	return (
		<details class="ep:border-b ep:border-obs-border/50 ep:px-3 ep:py-2">
			<summary class="ep:cursor-pointer ep:text-ui-small ep:text-obs-muted ep:touch-manipulation">
				Fact check
			</summary>
			<div class="ep:mt-2">
				<ActionButton
					label="Check this card against the web"
					icon="search-check"
					variant="secondary"
					size="sm"
					onClick={run}
				/>
			</div>
		</details>
	);
}
