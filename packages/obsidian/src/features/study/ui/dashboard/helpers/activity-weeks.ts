import { formatLocalDate } from "@true-recall/core/utils";

export interface ActivityDay {
	date: string;
	reviews: number;
	/** 0 = none, 1-4 = quarters of the user's own active days. */
	level: 0 | 1 | 2 | 3 | 4;
}

export interface Activity {
	days: ActivityDay[];
	/** Month names by week column. */
	months: { label: string; week: number }[];
	activeDays: number;
	reviews: number;
}

/**
 * The last day of an earlier page of `weeks` weeks. The page of today ends
 * mid-week, so it holds fewer days than the full pages before it.
 */
export function activityPageEnd(
	today: Date,
	weeks: number,
	pagesBack: number,
): Date {
	if (pagesBack === 0) return today;
	const daysOfFirstPage = (weeks - 1) * 7 + ((today.getDay() + 6) % 7) + 1;
	return new Date(
		today.getFullYear(),
		today.getMonth(),
		today.getDate() - daysOfFirstPage - (pagesBack - 1) * weeks * 7,
		12,
	);
}

/** The last `weeks` weeks up to `today`, Monday first, day by day. */
export function buildActivity(
	stats: Readonly<Record<string, { reviewsCompleted: number } | undefined>>,
	today: Date,
	weeks: number,
): Activity {
	const sinceMonday = (today.getDay() + 6) % 7;
	const count = (weeks - 1) * 7 + sinceMonday + 1;
	const raw = Array.from({ length: count }, (_, i) => {
		// Noon, and by calendar day: clock changes must not skip or repeat one.
		const day = new Date(
			today.getFullYear(),
			today.getMonth(),
			today.getDate() - (count - 1 - i),
			12,
		);
		const date = formatLocalDate(day);
		return { day, date, reviews: stats[date]?.reviewsCompleted ?? 0 };
	});

	const active = raw
		.map(({ reviews }) => reviews)
		.filter((reviews) => reviews > 0)
		.sort((a, b) => a - b);
	const quarter = (part: number) =>
		active[Math.ceil(active.length * part) - 1] ?? 0;
	const [q1, q2, q3] = [quarter(0.25), quarter(0.5), quarter(0.75)];
	const levelOf = (reviews: number): ActivityDay["level"] => {
		if (reviews === 0) return 0;
		if (reviews <= q1) return 1;
		if (reviews <= q2) return 2;
		return reviews <= q3 ? 3 : 4;
	};

	const months: Activity["months"] = [];
	raw.forEach(({ day }, i) => {
		const isFirstWeekOfMonth = i % 7 === 0 && day.getDate() <= 7;
		if (!isFirstWeekOfMonth) return;
		months.push({
			label: day.toLocaleDateString("en-US", { month: "short" }),
			week: i / 7,
		});
	});

	return {
		days: raw.map(({ date, reviews }) => ({
			date,
			reviews,
			level: levelOf(reviews),
		})),
		months,
		activeDays: active.length,
		reviews: active.reduce((sum, reviews) => sum + reviews, 0),
	};
}
