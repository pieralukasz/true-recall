import type { DaySpan } from "@true-recall/core/metrics/stats/stats-period";

export interface AxisLabel {
	text: string;
	/** Percent of the axis. */
	at: number;
}

const MIN_GAP = 7;

export function parseDay(day: string): Date {
	return new Date(`${day}T12:00:00`);
}

function monthAndDay(day: string): string {
	return parseDay(day).toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
	});
}

/** Dates every week for a month, then month names, then years. */
export function axisLabels(spans: readonly DaySpan[]): AxisLabel[] {
	const middleOf = (index: number) => ((index + 0.5) / spans.length) * 100;
	const totalDays = spans.reduce((sum, span) => sum + span.days.length, 0);

	if (totalDays <= 31) {
		return spans.flatMap((span, i) =>
			i % 7 === 3
				? [{ text: monthAndDay(span.days[0] ?? ""), at: middleOf(i) }]
				: [],
		);
	}

	const yearly = totalDays > 800;
	const labels: AxisLabel[] = [];
	spans.forEach((span, i) => {
		const start = span.days.find((day) =>
			day.endsWith(yearly ? "-01-01" : "-01"),
		);
		const at = middleOf(i);
		if (!start || at < 2 || at > 97) return;
		if (at - (labels.at(-1)?.at ?? -MIN_GAP) < MIN_GAP) return;
		labels.push({
			text: parseDay(start).toLocaleDateString(
				"en-US",
				yearly ? { year: "numeric" } : { month: "short" },
			),
			at,
		});
	});
	return labels;
}

/** "Sun, Dec 27" for a day, "Dec 21 – Dec 27" for more. */
export function spanTitle(span: DaySpan): string {
	const first = span.days[0] ?? "";
	const last = span.days.at(-1) ?? first;
	if (first === last) {
		return parseDay(first).toLocaleDateString("en-US", {
			weekday: "short",
			month: "short",
			day: "numeric",
		});
	}
	return `${monthAndDay(first)} – ${monthAndDay(last)}`;
}
