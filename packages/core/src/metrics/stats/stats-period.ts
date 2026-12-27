import { formatLocalDate } from "../../utils";

export type StatsPeriod = "1m" | "3m" | "1y" | "all";

/** Days that share one bar or one point of a chart, as YYYY-MM-DD keys. */
export interface DaySpan {
	days: string[];
}

const PERIOD_DAYS: Record<Exclude<StatsPeriod, "all">, number> = {
	"1m": 30,
	"3m": 91,
	"1y": 364,
};

/** Bars get too thin to read past about a hundred. */
function daysPerSpan(days: number): number {
	if (days <= 100) return 1;
	return days <= 800 ? 7 : 30;
}

/** Noon, and by calendar day: clock changes must not skip or repeat one. */
function dayKey(from: Date, offset: number): string {
	return formatLocalDate(
		new Date(from.getFullYear(), from.getMonth(), from.getDate() + offset, 12),
	);
}

/** Past days up to and including `today`; the last span always ends today. */
export function pastSpans(
	period: StatsPeriod,
	today: Date,
	firstDay?: string,
): DaySpan[] {
	const total =
		period === "all" ? daysSince(firstDay, today) + 1 : PERIOD_DAYS[period];
	const size = daysPerSpan(total);
	const spans: DaySpan[] = [];
	for (let end = 0; end < total; end += size) {
		const length = Math.min(size, total - end);
		spans.push({
			days: Array.from({ length }, (_, i) =>
				dayKey(today, -(end + length - 1 - i)),
			),
		});
	}
	return spans.reverse();
}

/** Days ahead, starting with `today`. */
export function futureSpans(
	period: Exclude<StatsPeriod, "all">,
	today: Date,
): DaySpan[] {
	const total = PERIOD_DAYS[period];
	const size = daysPerSpan(total);
	const spans: DaySpan[] = [];
	for (let start = 0; start < total; start += size) {
		const length = Math.min(size, total - start);
		spans.push({
			days: Array.from({ length }, (_, i) => dayKey(today, start + i)),
		});
	}
	return spans;
}

/** Without history a month is shown, so an empty chart keeps its shape. */
function daysSince(firstDay: string | undefined, today: Date): number {
	if (!firstDay) return PERIOD_DAYS["1m"] - 1;
	const todayUtc = Date.parse(formatLocalDate(today));
	return Math.max(
		0,
		Math.round((todayUtc - Date.parse(firstDay)) / 86_400_000),
	);
}

export function sumDays(
	span: DaySpan,
	amountOn: (day: string) => number,
): number {
	return span.days.reduce((sum, day) => sum + amountOn(day), 0);
}
