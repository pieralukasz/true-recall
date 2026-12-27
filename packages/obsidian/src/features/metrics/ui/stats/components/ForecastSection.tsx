import { useState } from "preact/hooks";

import {
	futureSpans,
	type StatsPeriod,
	sumDays,
} from "@true-recall/core/metrics/stats/stats-period";

import { Segments } from "@true-recall/obsidian/components";
import { countLabel } from "@true-recall/obsidian/features/study/ui/dashboard/helpers/count-label";

import type { StatsData } from "../hooks/use-stats-data";
import { BarChart, type BarSeries, ChartLegend } from "./BarChart";

const PERIODS: readonly { value: StatsPeriod; label: string }[] = [
	{ value: "1m", label: "Month" },
	{ value: "3m", label: "3 months" },
	{ value: "1y", label: "Year" },
	{ value: "all", label: "All" },
];

/** Reviews already planned. Overdue cards have no day, so the text adds them. */
export function ForecastSection({
	data: { forecast, lastPlannedDay, beyondForecast, overdue, today },
}: {
	data: StatsData;
}) {
	const [period, setPeriod] = useState<StatsPeriod>("3m");
	const spans = futureSpans(period, today, lastPlannedDay);
	const valuesOf = (group: "mature" | "young" | "learning") =>
		spans.map((span) =>
			sumDays(span, (day) => forecast[day]?.breakdown[group] ?? 0),
		);
	const all: BarSeries[] = [
		{ label: "Learning", tone: "bad", values: valuesOf("learning") },
		{ label: "Young", tone: "soft", values: valuesOf("young") },
		{ label: "Mature", tone: "strong", values: valuesOf("mature") },
	];
	const series = all.filter(({ values }) => values.some((value) => value > 0));
	const total = series
		.flatMap(({ values }) => values)
		.reduce((sum, value) => sum + value, 0);
	const perDay = Math.round(
		total / spans.reduce((sum, span) => sum + span.days.length, 0),
	);
	const overdueText =
		overdue > 0
			? ` ${overdue.toLocaleString("en-US")} overdue ${overdue === 1 ? "one comes" : "ones come"} on top.`
			: "";

	return (
		<section class="tr-page__section">
			<div class="tr-page__row">
				<h2 class="tr-page__heading">Coming up</h2>
				<Segments
					label="How far ahead"
					value={period}
					options={PERIODS}
					onChange={setPeriod}
				/>
			</div>
			<p class="tr-page__text">
				{countLabel(total, "review")} planned
				{perDay > 0 ? `, about ${perDay.toLocaleString("en-US")} a day` : ""}.
				{period === "all" && beyondForecast > 0
					? ` ${beyondForecast.toLocaleString("en-US")} more in over 5 years.`
					: ""}
				{overdueText}
			</p>
			{total > 0 ? (
				<>
					<BarChart label="Planned reviews" spans={spans} series={series} />
					{series.length > 1 ? <ChartLegend series={series} /> : null}
				</>
			) : null}
		</section>
	);
}
