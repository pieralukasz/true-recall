import { ActionButton } from "@true-recall/obsidian/components";
import { usePlugin } from "@true-recall/obsidian/preact";

import { countLabel } from "../helpers/count-label";
import type { OrphanedCardStats } from "../types";

export function OrphanedTab({ stats }: { stats: OrphanedCardStats }) {
	const plugin = usePlugin();
	const parts = [
		stats.new > 0 ? `${stats.new.toLocaleString("en-US")} new` : "",
		stats.learning > 0 ? `${stats.learning} in learning` : "",
		stats.due > 0 ? `${stats.due.toLocaleString("en-US")} due` : "",
	].filter(Boolean);

	return (
		<div class="tr-library__empty">
			<p class="ep:m-0 ep:text-obs-normal">
				{countLabel(stats.total, "card")} without a source note
			</p>
			{parts.length > 0 ? (
				<p class="ep:mt-1 ep:mb-0">{parts.join(", ")}</p>
			) : null}
			<ActionButton
				label="Open in card browser"
				variant="secondary"
				class="ep:mt-4"
				onClick={() => void plugin.openCardBrowser({ orphaned: true })}
			/>
		</div>
	);
}
