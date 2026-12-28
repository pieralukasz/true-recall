import { useState } from "preact/hooks";

import {
	type DaySpan,
	sumDays,
} from "@true-recall/core/metrics/stats/stats-period";
import type { DailyAnswers } from "@true-recall/core/types";

import { countLabel } from "@true-recall/obsidian/features/study/ui/dashboard/helpers/count-label";

import { parseDay, spanTitle } from "../helpers/chart-spans";
import { ChartAxis, ChartTooltip } from "./ChartParts";

type Answers = Readonly<Record<string, DailyAnswers | undefined>>;

interface RecallPoint {
	span: DaySpan;
	/** Percent across the chart. */
	at: number;
	asked: number;
	percent: number;
}

/** Fewer answers than this would make the line jump at random. */
const MIN_ANSWERS = { day: 5, longer: 20 };

/** Spans in a row the line may skip and still be one line. */
const MAX_GAP = 4;

/** How much was remembered, against the goal the scheduler works towards. */
export function RecallSection({
	answers,
	spans,
	goal,
}: {
	answers: Answers;
	spans: readonly DaySpan[];
	/** Percent. */
	goal: number;
}) {
	const counted = spans.map((span) => ({
		span,
		asked: sumDays(span, (day) => answers[day]?.fromReview ?? 0),
		recalled: sumDays(span, (day) => answers[day]?.recalled ?? 0),
	}));
	const asked = counted.reduce((sum, item) => sum + item.asked, 0);
	const recalled = counted.reduce((sum, item) => sum + item.recalled, 0);

	if (asked === 0) return <NothingReviewed answers={answers} />;

	const points = counted.map((item, i): RecallPoint | null => {
		const enough =
			item.span.days.length > 1 ? MIN_ANSWERS.longer : MIN_ANSWERS.day;
		return item.asked >= enough
			? {
					span: item.span,
					at: ((i + 0.5) / counted.length) * 100,
					asked: item.asked,
					percent: (item.recalled / item.asked) * 100,
				}
			: null;
	});

	return (
		<section>
			<h1 class="tr-page__title">
				{Math.round((recalled / asked) * 100)}% remembered{" "}
				<span class="tr-page__title-aside">goal {goal}%</span>
			</h1>
			<p class="tr-page__text">
				You knew the answer in {recalled.toLocaleString("en-US")} of{" "}
				{countLabel(asked, "review")} of cards you had already learned.
			</p>
			{points.some(Boolean) ? (
				<div class="tr-page__panel">
					<RecallChart points={points} goal={goal} />
					<ChartAxis spans={spans} />
				</div>
			) : null}
		</section>
	);
}

function NothingReviewed({ answers }: { answers: Answers }) {
	const last = Object.values(answers)
		.filter((day) => day && day.fromReview > 0)
		.at(-1)?.date;
	return (
		<section>
			<h1 class="tr-page__title">
				No reviews{" "}
				<span class="tr-page__title-aside">
					{last ? "in this period" : "yet"}
				</span>
			</h1>
			<p class="tr-page__text">
				{last
					? `Your last one was on ${parseDay(last).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}.`
					: "Once cards come back for review, you will see here how many you remember."}
			</p>
		</section>
	);
}

/** Percent of the plot: the drawing stretches to the column. */
function RecallChart({
	points,
	goal,
}: {
	points: readonly (RecallPoint | null)[];
	goal: number;
}) {
	const [hovered, setHovered] = useState<RecallPoint | null>(null);
	const drawn = points.filter((point) => point !== null);
	const last = drawn.at(-1);
	const lowest = Math.min(
		goal - 10,
		...drawn.map(({ percent }) => percent - 3),
	);
	const floor = Math.max(0, Math.floor(lowest / 5) * 5);
	const yOf = (percent: number) => ((100 - percent) / (100 - floor)) * 100;

	// A few days off keep the line; a longer break ends it. "l0 0" shows a
	// point that stands alone.
	let previous = Number.NEGATIVE_INFINITY;
	const line = points
		.map((point, i) => {
			if (!point) return "";
			const to = `${point.at} ${yOf(point.percent)}`;
			const command = i - previous <= MAX_GAP ? `L${to}` : `M${to}l0 0`;
			previous = i;
			return command;
		})
		.join("");

	const hover = (event: PointerEvent) => {
		const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
		const at = ((event.clientX - box.left) / box.width) * 100;
		setHovered(
			drawn.reduce((best, point) =>
				Math.abs(point.at - at) < Math.abs(best.at - at) ? point : best,
			),
		);
	};

	return (
		<div class="tr-chart">
			<div
				class="tr-page__plot tr-recall"
				role="img"
				aria-label={`Share of reviews you remembered, now ${Math.round(last?.percent ?? 0)}%, goal ${goal}%`}
				onPointerMove={hover}
				onPointerLeave={() => setHovered(null)}
			>
				<svg
					viewBox="0 0 100 100"
					preserveAspectRatio="none"
					aria-hidden="true"
				>
					<path class="tr-page__line" d={line} />
				</svg>
				<div class="tr-recall__goal" style={{ top: `${yOf(goal)}%` }}>
					<span>Goal {goal}%</span>
				</div>
				{[last, hovered].map((point, i) =>
					point ? (
						<span
							key={i === 0 ? "last" : "hovered"}
							class="tr-page__marker"
							style={{ left: `${point.at}%`, top: `${yOf(point.percent)}%` }}
						/>
					) : null,
				)}
				{last ? (
					<span
						class="tr-recall__now"
						data-side={last.at > 85 ? "left" : "right"}
						style={{ left: `${last.at}%`, top: `${yOf(last.percent)}%` }}
					>
						{Math.round(last.percent)}%
					</span>
				) : null}
			</div>
			{hovered ? (
				<ChartTooltip
					at={hovered.at}
					title={`${Math.round(hovered.percent)}% remembered`}
				>
					<div>{spanTitle(hovered.span)}</div>
					<div>{countLabel(hovered.asked, "review")}</div>
				</ChartTooltip>
			) : null}
		</div>
	);
}
