import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestCard, createTestContext } from "./__setup__/test-database";

type TestContext = Awaited<ReturnType<typeof createTestContext>>;

const AGAIN = 1;
const HARD = 2;
const GOOD = 3;
const NEW = 0;
const LEARNING = 1;
const REVIEW = 2;

describe("getDailyAnswers", () => {
	let ctx: TestContext;

	beforeEach(async () => {
		vi.useFakeTimers();
		ctx = await createTestContext();
		for (const [id, sourceUid] of [
			["card-a", "uid-a"],
			["card-archived", "uid-archived"],
			["card-loose", undefined],
		] as const) {
			ctx.cards.set(id, createTestCard({ id, sourceUid }));
		}
	});

	afterEach(() => {
		ctx.close();
		vi.useRealTimers();
	});

	/** Month is 1-based, the time is local. */
	function review(
		cardId: string,
		at: [month: number, day: number, hour: number, minute: number],
		rating: number,
		state: number,
		presetName?: string,
	): void {
		vi.setSystemTime(new Date(2026, at[0] - 1, at[1], at[2], at[3]));
		ctx.stats.addReviewLog(cardId, rating, 7, 0, state, 1000, presetName);
	}

	it("puts answers from after midnight on the study day before", () => {
		review("card-a", [3, 1, 23, 50], GOOD, REVIEW);
		review("card-a", [3, 2, 3, 59], GOOD, REVIEW);
		review("card-a", [3, 2, 4, 0], GOOD, REVIEW);

		expect(
			ctx.stats
				.getDailyAnswers(4)
				.map((day) => [day.date, day.reviewsCompleted]),
		).toEqual([
			["2026-03-01", 2],
			["2026-03-02", 1],
		]);
	});

	it("counts Hard as remembered and leaves out cards still being learned", () => {
		review("card-a", [3, 1, 10, 0], AGAIN, NEW);
		review("card-a", [3, 1, 10, 1], GOOD, LEARNING);
		review("card-a", [3, 1, 12, 0], HARD, REVIEW);
		review("card-a", [3, 1, 13, 0], AGAIN, REVIEW);

		expect(ctx.stats.getDailyAnswers(4)).toEqual([
			{
				date: "2026-03-01",
				reviewsCompleted: 4,
				again: 2,
				hard: 1,
				good: 1,
				easy: 0,
				fromNew: 1,
				fromLearning: 1,
				fromReview: 2,
				recalled: 1,
				timeMs: 4000,
			},
		]);
	});

	it("filters by preset and archived note, and keeps cards without a note", () => {
		review("card-a", [3, 1, 10, 0], GOOD, REVIEW, "Medical");
		review("card-a", [3, 1, 11, 0], GOOD, REVIEW);
		review("card-archived", [3, 1, 12, 0], GOOD, REVIEW);
		review("card-loose", [3, 1, 13, 0], GOOD, REVIEW);

		const count = (opts: Parameters<typeof ctx.stats.getDailyAnswers>[1]) =>
			ctx.stats.getDailyAnswers(4, opts)[0]?.reviewsCompleted;
		expect(count({ excludeSourceUids: ["uid-archived"] })).toBe(3);
		expect(count({ presetNames: ["Default"] })).toBe(3);
		expect(
			count({
				presetNames: ["Default"],
				excludeSourceUids: ["uid-archived"],
			}),
		).toBe(2);
	});
});
