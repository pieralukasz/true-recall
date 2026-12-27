import { describe, expect, it } from "vitest";

import { buildActivity } from "@true-recall/obsidian/features/study/ui/dashboard/helpers/activity-weeks";

describe("buildActivity", () => {
	it("covers every calendar day once, from a Monday to today", () => {
		// Crosses both clock changes and a leap day.
		const { days, months } = buildActivity({}, new Date(2024, 11, 27), 52);
		expect(days[0]?.date).toBe("2024-01-01");
		expect(days.at(-1)?.date).toBe("2024-12-27");
		expect(new Set(days.map((day) => day.date)).size).toBe(362);
		expect(days).toHaveLength(51 * 7 + 5);
		expect(months).toHaveLength(12);
	});

	it("ranks days against the user's own active days", () => {
		const stats = Object.fromEntries(
			[10, 20, 30, 400].map((reviewsCompleted, i) => [
				`2024-12-2${i + 3}`,
				{ reviewsCompleted },
			]),
		);
		const activity = buildActivity(stats, new Date(2024, 11, 27), 2);
		const levels = activity.days.slice(-5).map((day) => day.level);
		expect(levels).toEqual([1, 2, 3, 4, 0]);
		expect(activity).toMatchObject({ activeDays: 4, reviews: 460 });
	});
});
