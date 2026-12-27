import { useState } from "preact/hooks";

import type { FSRSPreset } from "@true-recall/core/types";

import { Clickable } from "@true-recall/obsidian/components";
import { countLabel } from "@true-recall/obsidian/features/study/ui/dashboard/helpers/count-label";
import { useIcon, usePlugin } from "@true-recall/obsidian/preact";
import { cn } from "@true-recall/obsidian/utils/cn";

import { plainDays } from "../helpers/plain-days";

/** Enough reviews to fit the first weights, and to be worth fitting again. */
const REVIEWS_FOR_FIRST = 400;
const REVIEWS_FOR_NEXT = 1000;

/** Each preset: its goal, and when its weights were last fitted. */
export function SchedulerSection({ presets }: { presets: FSRSPreset[] }) {
	const [openPreset, setOpenPreset] = useState<string | null>(null);
	return (
		<section class="tr-page__section">
			<div class="tr-page__row">
				<h2 class="tr-page__heading">Scheduler</h2>
				<span class="tr-page__meta">Goal</span>
			</div>
			<div class="tr-page__list tr-page__bleed">
				{presets.map((preset) => (
					<PresetRow
						key={preset.name}
						preset={preset}
						isOpen={openPreset === preset.name}
						onToggle={() =>
							setOpenPreset(openPreset === preset.name ? null : preset.name)
						}
					/>
				))}
			</div>
		</section>
	);
}

function PresetRow({
	preset,
	isOpen,
	onToggle,
}: {
	preset: FSRSPreset;
	isOpen: boolean;
	onToggle: () => void;
}) {
	const plugin = usePlugin();
	const chevronRef = useIcon("chevron-right");
	const { lastOptimization, lastOptimizationReviewCount } = preset;
	const reviews = plugin.cardStore.stats.getReviewCountForPreset(preset.name);
	const newReviews = Math.max(0, reviews - (lastOptimizationReviewCount ?? 0));
	const isWorthOptimizing = lastOptimization
		? newReviews >= REVIEWS_FOR_NEXT
		: reviews >= REVIEWS_FOR_FIRST;

	return (
		<>
			<Clickable class="tr-row" aria-expanded={isOpen} onClick={onToggle}>
				<span class="tr-row__main">
					<span
						ref={chevronRef}
						class={cn("tr-row__chevron", isOpen && "is-open")}
					/>
					<span class="tr-row__name">{preset.name}</span>
				</span>
				{isWorthOptimizing ? (
					<span class="tr-chip tr-row__extra">Worth optimizing</span>
				) : null}
				<span class="tr-row__meta">
					{lastOptimization
						? `Optimized ${timeAgo(lastOptimization)}`
						: "Never optimized"}
				</span>
				<span class="tr-row__count">
					{Math.round(preset.requestRetention * 100)}%
				</span>
			</Clickable>
			{isOpen ? (
				<PresetDetails
					preset={preset}
					newReviews={newReviews}
					isWorthOptimizing={isWorthOptimizing}
				/>
			) : null}
		</>
	);
}

const CONVERGENCE = {
	converged: "Converged",
	max_iterations: "Stopped at the limit of steps",
	insufficient_data: "Not enough data",
};

function PresetDetails({
	preset,
	newReviews,
	isWorthOptimizing,
}: {
	preset: FSRSPreset;
	newReviews: number;
	isWorthOptimizing: boolean;
}) {
	const {
		lastOptimization,
		lastOptimizationMetrics: metrics,
		weights,
	} = preset;
	return (
		<div class="tr-preset-details">
			<p>
				{countLabel(newReviews, "review")}
				{lastOptimization ? " since the last optimization." : "."}
				{isWorthOptimizing ? " Enough to fit the weights to you." : ""}
			</p>
			{metrics ? (
				<p>
					Error (RMSE) {metrics.rmse.toFixed(4)}, log loss{" "}
					{metrics.logLoss.toFixed(4)}. {CONVERGENCE[metrics.convergenceStatus]}
					.
				</p>
			) : null}
			{weights?.length ? (
				<code>{weights.map((weight) => weight.toFixed(4)).join(", ")}</code>
			) : (
				<p>Uses the standard FSRS weights.</p>
			)}
		</div>
	);
}

function timeAgo(iso: string): string {
	const days = (Date.now() - new Date(iso).getTime()) / 86_400_000;
	return days < 1 ? "today" : `${plainDays(days)} ago`;
}
