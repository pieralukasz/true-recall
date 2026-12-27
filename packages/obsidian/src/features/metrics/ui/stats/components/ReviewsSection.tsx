import { useState } from "preact/hooks";

import {
	type DaySpan,
	sumDays,
} from "@true-recall/core/metrics/stats/stats-period";

import { Segments } from "@true-recall/obsidian/components";
import { countLabel } from "@true-recall/obsidian/features/study/ui/dashboard/helpers/count-label";

import type { StatsData } from "../hooks/use-stats-data";
import { BarChart, type BarSeries, ChartLegend } from "./BarChart";

type ReviewsView = "answers" | "age" | "added";

const VIEWS: readonly { value: ReviewsView; label: string }[] = [
	{ value: "answers", label: "Answers" },
	{ value: "age", label: "New and old" },
	{ value: "added", label: "Added" },
];

const SERIES = {
	answers: [
		{ label: "Again", tone: "bad", field: "again" },
		{ label: "Hard", tone: "strong", field: "hard" },
		{ label: "Good", tone: "medium", field: "good" },
		{ label: "Easy", tone: "soft", field: "easy" },
	],
	age: [
		{ label: "New", tone: "soft", field: "fromNew" },
		{ label: "Learning", tone: "medium", field: "fromLearning" },
		{ label: "Review", tone: "strong", field: "fromReview" },
	],
} as const;

/** What was done: how reviews went, which cards they were, what was added. */
export function ReviewsSection({
	data: { answers, added },
	spans,
}: {
	data: StatsData;
	spans: readonly DaySpan[];
}) {
	const [view, setView] = useState<ReviewsView>("answers");
	const time = spans.map((span) =>
		sumDays(span, (day) => answers[day]?.timeMs ?? 0),
	);
	const series: BarSeries[] =
		view === "added"
			? [
					{
						label: "Added",
						tone: "medium",
						values: spans.map((span) =>
							sumDays(span, (day) => added[day] ?? 0),
						),
					},
				]
			: SERIES[view].map(({ label, tone, field }) => ({
					label,
					tone,
					values: spans.map((span) =>
						sumDays(span, (day) => answers[day]?.[field] ?? 0),
					),
				}));
	const total = series
		.flatMap(({ values }) => values)
		.reduce((sum, value) => sum + value, 0);
	const studiedDays = spans
		.flatMap((span) => span.days)
		.filter((day) => (answers[day]?.reviewsCompleted ?? 0) > 0).length;

	return (
		<section class="tr-page__section">
			<div class="tr-page__row">
				<h2 class="tr-page__heading">Reviews</h2>
				<Segments
					label="What to show"
					value={view}
					options={VIEWS}
					onChange={setView}
				/>
			</div>
			{total === 0 ? (
				<p class="tr-chart__empty">Nothing in this period</p>
			) : (
				<>
					<p class="tr-page__text">
						{view === "added"
							? `${countLabel(total, "new card")}.`
							: describeReviews(
									total,
									studiedDays,
									time.reduce((sum, value) => sum + value, 0),
								)}
					</p>
					<BarChart
						label={view === "added" ? "Cards added" : "Reviews"}
						spans={spans}
						series={series}
						details={
							view === "added"
								? undefined
								: (i) => <div>{shortTime(time[i] ?? 0)}</div>
						}
					/>
					{series.length > 1 ? <ChartLegend series={series} /> : null}
				</>
			)}
		</section>
	);
}

function shortTime(ms: number): string {
	const minutes = Math.round(ms / 60_000);
	return minutes < 120 ? `${minutes} min` : `${Math.round(minutes / 60)} h`;
}

function describeReviews(
	reviews: number,
	studiedDays: number,
	ms: number,
): string {
	const minutes = Math.round(ms / 60_000);
	const perDay = Math.round(reviews / Math.max(1, studiedDays));
	const time =
		minutes < 120
			? countLabel(minutes, "minute")
			: countLabel(Math.round(minutes / 60), "hour");
	return `${countLabel(reviews, "review")} on ${countLabel(studiedDays, "day")}, about ${perDay.toLocaleString("en-US")} on a day you study. ${time} in total.`;
}
