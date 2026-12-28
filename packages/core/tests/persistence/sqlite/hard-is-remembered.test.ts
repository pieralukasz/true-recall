import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestCard, createTestContext } from "./__setup__/test-database";

const AGAIN = 1;
const HARD = 2;
const GOOD = 3;
const REVIEW = 2;

describe("Hard is a remembered answer", () => {
	let ctx: Awaited<ReturnType<typeof createTestContext>>;

	beforeEach(async () => {
		vi.useFakeTimers();
		ctx = await createTestContext();
		ctx.cards.set("card-a", createTestCard({ id: "card-a", sourceUid: "uid" }));
		for (const [minute, rating] of [AGAIN, HARD, GOOD, HARD].entries()) {
			vi.setSystemTime(new Date(2026, 2, 1, 10, minute));
			ctx.stats.addReviewLog("card-a", rating, 7, 0, REVIEW, 1000);
		}
	});

	afterEach(() => {
		ctx.close();
		vi.useRealTimers();
	});

	it("in the retention of a note", () => {
		expect(ctx.stats.getNotePerformance()).toMatchObject([
			{ sourceUid: "uid", retentionRate: 75 },
		]);
		expect(ctx.stats.getNotePerformanceFiltered([])).toMatchObject([
			{ sourceUid: "uid", retentionRate: 75 },
		]);
	});

	it("in the answer streak", () => {
		expect(ctx.stats.getAnswerStreakInfo()).toEqual({
			current: 3,
			todayBest: 3,
			allTimeBest: 3,
		});
	});
});
