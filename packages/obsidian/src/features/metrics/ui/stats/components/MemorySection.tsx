import { useState } from "preact/hooks";

import { Segments } from "@true-recall/obsidian/components";

import { plainDays } from "../helpers/plain-days";
import type { StatsData } from "../hooks/use-stats-data";

type MemoryView = "recall" | "interval" | "stability" | "difficulty";

const VIEWS: readonly { value: MemoryView; label: string }[] = [
	{ value: "recall", label: "Recall now" },
	{ value: "interval", label: "Interval" },
	{ value: "stability", label: "Stability" },
	{ value: "difficulty", label: "Difficulty" },
];

const RECALL_LABELS = ["Under 50%", "50–70%", "70–85%", "85–95%", "Over 95%"];

/** What FSRS knows about the cards, one property at a time. */
export function MemorySection({ data }: { data: StatsData }) {
	const [view, setView] = useState<MemoryView>("recall");
	if (data.health.cardCount === 0) return null;

	const bars =
		view === "recall"
			? data.health.distribution.map(({ count }, i) => ({
					label: RECALL_LABELS[i] ?? "",
					count,
				}))
			: data.distributions[view].histogram.map(({ label, count }) => ({
					label: shortLabel(label),
					count,
				}));
	const highest = Math.max(1, ...bars.map(({ count }) => count));

	return (
		<section class="tr-page__section">
			<div class="tr-page__row">
				<h2 class="tr-page__heading">Memory</h2>
				<Segments
					label="Property"
					value={view}
					options={VIEWS}
					onChange={setView}
				/>
			</div>
			{bars.length === 0 ? (
				<p class="tr-chart__empty">No cards in review yet</p>
			) : (
				<>
					<p class="tr-page__text">{describe(view, data)}</p>
					<div class="tr-histogram">
						{bars.map(({ label, count }) => (
							<div key={label}>
								<span>{count.toLocaleString("en-US")}</span>
								<i style={{ height: `${(count / highest) * 100}px` }} />
								<em>{label}</em>
							</div>
						))}
					</div>
				</>
			)}
		</section>
	);
}

/** "1 (Easy)" → "Easy", "1-2w" → "1–2w" */
function shortLabel(label: string): string {
	return label.replace(/^\d+ \((.+)\)$/, "$1").replace("-", "–");
}

function describe(view: MemoryView, { health, distributions }: StatsData) {
	switch (view) {
		case "recall":
			return `If you were asked now, you would remember about ${health.averageRetention}% of the cards you have studied.`;
		case "interval":
			return `Half of your cards come back after ${plainDays(distributions.interval.stats.median)} or later.`;
		case "stability":
			return `Half of your cards stay in memory for ${plainDays(distributions.stability.stats.median)} or longer.`;
		case "difficulty":
			return `Half of your cards have a difficulty of ${distributions.difficulty.stats.median.toFixed(1)} or less, out of 10.`;
	}
}
