import { useEffect, useState } from "preact/hooks";

import { formatEstimatedTime } from "@true-recall/core/helpers/time-estimate";
import {
	type BacklogForecast,
	type CatchUpPlan,
	DAILY_MINUTES_CHOICES,
	forecastBacklog,
	reviewMinutes,
} from "@true-recall/core/services/review/catch-up-plan";
import type { CardSchedulingMeta } from "@true-recall/core/types";

import { withoutReservedCards } from "@true-recall/obsidian/features/study/services/today-state";
import { usePlugin } from "@true-recall/obsidian/preact";
import { notify } from "@true-recall/obsidian/services/notification.service";

import { countLabel } from "./TodayPanel";

/** Forecasts follow the backlog in steps, not after every answered card. */
const WAITING_STEP = 100;

function describePace(forecast: BacklogForecast): string {
	const days = forecast.caughtUpAfterDays;
	if (days !== null) {
		if (days <= 1) return "You catch up tomorrow.";
		const time =
			days < 14
				? countLabel(days, "day")
				: days < 70
					? countLabel(Math.round(days / 7), "week")
					: countLabel(Math.round(days / 30), "month");
		return `At this pace you catch up in about ${time}.`;
	}
	const left = forecast.waiting.at(-1) ?? 0;
	const rounded = Math.round(left / 100) * 100;
	return `At this pace about ${rounded.toLocaleString("en-US")} are left in 6 months.`;
}

/** How much time to give a backlog each day, and where that leads. */
export function CatchUpSection({
	plan,
	activeCards,
}: {
	plan: CatchUpPlan;
	activeCards: CardSchedulingMeta[];
}) {
	const plugin = usePlugin();
	const [forecast, setForecast] = useState<BacklogForecast | null>(null);
	const { minutes, perDay, waiting } = plan;
	const waitingStep = Math.round(waiting / WAITING_STEP);

	// biome-ignore lint/correctness/useExhaustiveDependencies: the cards change with every answer; waitingStep says when it matters
	useEffect(() => {
		if (minutes === null) {
			setForecast(null);
			return;
		}
		// After paint: it takes tens of milliseconds on a large collection.
		const timer = window.setTimeout(() => {
			setForecast(
				forecastBacklog(
					withoutReservedCards(activeCards, plugin.settings),
					perDay,
					plugin.fsrsService,
					plugin.settings.dayStartHour,
					new Date(),
				),
			);
		}, 50);
		return () => window.clearTimeout(timer);
	}, [minutes, perDay, waitingStep, plugin]);

	const choose = (value: number) => {
		void plugin
			.saveSettings({ dailyMinutes: value })
			.catch((error) => notify().operationFailed("save the daily time", error));
	};

	return (
		<section class="tr-today__section">
			<div class="tr-today__row">
				<h2 class="tr-today__heading">Time per day</h2>
				<div class="tr-today__segments" role="group" aria-label="Time per day">
					{[...DAILY_MINUTES_CHOICES, 0].map((value) => (
						<button
							key={value}
							type="button"
							aria-pressed={(minutes ?? 0) === value}
							onClick={() => choose(value)}
						>
							{value === 0 ? "All" : `${value} min`}
						</button>
					))}
				</div>
			</div>
			<p class="tr-today__text">
				{countLabel(waiting, "review")} {waiting === 1 ? "is" : "are"} waiting.{" "}
				{minutes === null
					? `That is about ${formatEstimatedTime(reviewMinutes(waiting))}. Pick a time per day to spread them out.`
					: forecast
						? describePace(forecast)
						: ""}
			</p>
			{minutes !== null ? <BacklogChart forecast={forecast} /> : null}
		</section>
	);
}

/** Unit square: the drawing stretches to the column, the labels stay text. */
function BacklogChart({ forecast }: { forecast: BacklogForecast | null }) {
	const values = forecast?.waiting ?? [];
	const max = Math.max(1, ...values);
	const last = values.length - 1;
	const line = values
		.map(
			(value, i) =>
				`${i ? "L" : "M"}${(i / last) * 100} ${100 - (value / max) * 96}`,
		)
		.join("");
	const start = new Date();
	const labels = [0, 2, 4, 6].map((step) =>
		step === 0
			? "Now"
			: new Date(
					start.getTime() + step * (forecast?.stepDays ?? 30) * 86_400_000,
				).toLocaleDateString("en-US", { month: "short" }),
	);
	const end = values.at(-1) ?? 0;

	return (
		<div
			class="tr-today__chart"
			role="img"
			aria-label={
				forecast
					? `Reviews waiting over the next 6 months, from ${values[0]} to ${end}`
					: "Forecast is being calculated"
			}
		>
			<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
				{forecast ? (
					<>
						<path class="tr-today__area" d={`${line}L100 100L0 100Z`} />
						<path class="tr-today__line" d={line} />
					</>
				) : null}
			</svg>
			<div class="tr-today__axis" aria-hidden="true">
				{labels.map((label) => (
					<span key={label}>{label}</span>
				))}
			</div>
		</div>
	);
}
