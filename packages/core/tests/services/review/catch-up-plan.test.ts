import { State } from "ts-fsrs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FSRSService } from "../../../src/services/fsrs/fsrs.service";
import {
	forecastBacklog,
	resolveCatchUpPlan,
} from "../../../src/services/review/catch-up-plan";
import { ReviewService } from "../../../src/services/review/review.service";
import type { FSRSFlashcardItem } from "../../../src/types";
import {
	createDefaultFSRSSettings,
	createMockFlashcard,
} from "../../mocks/fsrs.mocks";

const NOW = new Date("2024-06-15T10:00:00Z");
const DAY = 86_400_000;

/** A card last seen `overdueDays + stability` days ago: more overdue, less remembered. */
function overdue(id: string, overdueDays: number, stability = 20) {
	return createMockFlashcard({
		id,
		fsrs: {
			state: State.Review,
			due: new Date(NOW.getTime() - overdueDays * DAY).toISOString(),
			lastReview: new Date(
				NOW.getTime() - (overdueDays + stability) * DAY,
			).toISOString(),
			stability,
			difficulty: 5,
			scheduledDays: stability,
		},
	});
}

function inState(id: string, state: State, dueInMinutes: number) {
	return createMockFlashcard({
		id,
		fsrs: {
			state,
			due: new Date(NOW.getTime() + dueInMinutes * 60_000).toISOString(),
			stability: 0.4,
			difficulty: 5,
		},
	});
}

describe("resolveCatchUpPlan", () => {
	// 8 seconds a review: 20 minutes are 150 reviews, an hour is 450.
	it.each([
		["an ordinary day", { waiting: 450, reviewedToday: 0, setting: null }],
		[
			"a chosen time that fits",
			{ waiting: 90, reviewedToday: 60, setting: 20 },
		],
		["no limit, ordinary day", { waiting: 450, reviewedToday: 0, setting: 0 }],
		["nothing waiting", { waiting: 0, reviewedToday: 200, setting: 20 }],
	])("needs no plan: %s", (_label, input) => {
		expect(resolveCatchUpPlan(input)).toBeNull();
	});

	it("gives a backlog a daily share and counts down today's reviews", () => {
		const at = (reviewedToday: number) =>
			resolveCatchUpPlan({ waiting: 10_000, reviewedToday, setting: null });
		expect(at(0)).toMatchObject({ minutes: 20, perDay: 150, today: 150 });
		expect(at(100)?.today).toBe(50);
		expect(at(400)?.today).toBe(0);
	});

	it("keeps the whole backlog when the user wants no limit", () => {
		expect(
			resolveCatchUpPlan({ waiting: 10_000, reviewedToday: 0, setting: 0 }),
		).toMatchObject({ minutes: null, today: 10_000 });
	});
});

describe("catching up", () => {
	let fsrs: FSRSService;
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(NOW);
		fsrs = new FSRSService(createDefaultFSRSSettings());
	});
	afterEach(() => vi.useRealTimers());

	const queue = (cards: FSRSFlashcardItem[], cardLimit: number) =>
		new ReviewService()
			.buildQueue(cards, fsrs, {
				newCardsLimit: 20,
				reviewsLimit: 1,
				reviewedToday: new Set(),
				newCardsStudiedToday: 0,
				catchUp: { cardLimit },
			})
			.map((card) => card.id);

	it("starts with learning, then the best remembered, without new cards", () => {
		const cards = [
			overdue("forgotten", 400),
			overdue("fresh", 1),
			overdue("fading", 60),
			inState("new", State.New, -1),
			inState("learning", State.Learning, -1),
			overdue("future", -5),
		];
		expect(queue(cards, 10)).toEqual([
			"learning",
			"fresh",
			"fading",
			"forgotten",
		]);
	});

	it("stops at the share, keeping learning steps that return later today", () => {
		const cards = [
			overdue("a", 1),
			overdue("b", 2),
			overdue("c", 3),
			inState("later", State.Learning, 5),
		];
		expect(queue(cards, 2)).toEqual(["a", "b", "later"]);
	});

	it("forecasts a shrinking backlog, faster with more time", () => {
		const cards = Array.from({ length: 2_000 }, (_, i) =>
			overdue(`card-${i}`, 1 + (i % 200), 5 + (i % 60)),
		);
		const slow = forecastBacklog(cards, 20, fsrs, 4, NOW);
		const fast = forecastBacklog(cards, 200, fsrs, 4, NOW);
		expect(slow.waiting[0]).toBe(2_000);
		expect(slow.caughtUpAfterDays).toBeNull();
		expect(fast.caughtUpAfterDays).toBeGreaterThan(5);
		expect(fast.waiting.at(-1)).toBeLessThan(slow.waiting.at(-1) ?? 0);
		expect(forecastBacklog([], 20, fsrs, 4, NOW).caughtUpAfterDays).toBe(0);
	});

	it("forecasts cards due later today as waiting, like the queue", () => {
		const cards = Array.from({ length: 1_000 }, (_, i) =>
			overdue(`card-${i}`, -0.2),
		);
		const { waiting, caughtUpAfterDays } = forecastBacklog(
			cards,
			150,
			fsrs,
			4,
			NOW,
		);
		expect(waiting[0]).toBe(1_000);
		expect(caughtUpAfterDays).toBeGreaterThan(1);
	});
});
