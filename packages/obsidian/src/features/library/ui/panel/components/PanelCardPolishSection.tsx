import type { FSRSFlashcardItem } from "@true-recall/core/types/fsrs/card.types";

import { polishCard } from "@true-recall/obsidian/features/ai-chat/card-actions";
import { AiPresetList } from "@true-recall/obsidian/features/library/ui/panel/components/AiPresetList";
import { runnableCardPolishPresets } from "@true-recall/obsidian/features/library/ui/panel/utils/card-polish.utils";
import { usePlugin } from "@true-recall/obsidian/preact";

/** Card Polish presets, one-click runnable, shown right under Scheduling
 * Details in the card detail view. */
export function PanelCardPolishSection({ card }: { card: FSRSFlashcardItem }) {
	const plugin = usePlugin();
	const presets = runnableCardPolishPresets(plugin.settings);
	if (presets.length === 0) return null;

	return (
		<details class="ep:border-b ep:border-obs-border/50 ep:px-3 ep:py-2">
			<summary class="ep:cursor-pointer ep:text-ui-small ep:text-obs-muted ep:touch-manipulation">
				Card Polish
			</summary>
			<div class="ep:mt-2">
				<AiPresetList
					presets={presets}
					onRun={(preset) => void polishCard(plugin, card, preset, "chat")}
				/>
			</div>
		</details>
	);
}
