import { describe, expect, it } from "vitest";

import { DEFAULT_SETTINGS } from "@true-recall/core/constants";
import type { TrueRecallSettings } from "@true-recall/core/types";

import { resolveTodayState } from "@true-recall/obsidian/features/study/services/today-state";

function today(options: {
	waiting: number;
	queue?: Partial<{ due: number; new: number; learning: number }>;
	reviewedToday?: number;
	settings?: Partial<TrueRecallSettings>;
}) {
	return resolveTodayState({
		activeCards: [],
		queue: { due: options.waiting, new: 0, learning: 0, ...options.queue },
		reviewedToday: options.reviewedToday ?? 0,
		settings: { ...DEFAULT_SETTINGS, ...options.settings },
		fsrsService: { getReviewCards: () => new Array(options.waiting) as never },
		now: new Date(),
	});
}

describe("resolveTodayState", () => {
	it("runs the normal queue on an ordinary day", () => {
		expect(today({ waiting: 40, queue: { new: 5, learning: 2 } })).toEqual({
			plan: null,
			total: 47,
			session: { mode: "all_due" },
		});
	});

	it("runs one daily share of a backlog and nothing once it is done", () => {
		const options = { waiting: 9_999, queue: { new: 20 } };
		expect(today(options)).toMatchObject({
			total: 150,
			session: { mode: "catch_up", cardLimit: 150 },
		});
		expect(today({ ...options, reviewedToday: 150 }).total).toBe(0);
	});

	it("still finishes learning steps after the share is done", () => {
		const state = today({
			waiting: 9_999,
			queue: { learning: 3 },
			reviewedToday: 150,
		});
		expect(state.session).toEqual({ mode: "catch_up", cardLimit: 3 });
	});

	it("runs everything when the user asks for no limit", () => {
		const state = today({ waiting: 9_999, settings: { dailyMinutes: 0 } });
		expect(state).toMatchObject({
			total: 9_999,
			session: { mode: "all_due" },
			plan: { minutes: null },
		});
	});

	it("leaves r-mode sessions to their own size", () => {
		const rMode = {
			...DEFAULT_SETTINGS.rMode,
			enabled: true,
			defaultSessionSize: 30,
		};
		expect(today({ waiting: 9_999, settings: { rMode } })).toMatchObject({
			plan: null,
			session: { mode: "all_due", rModeTargetCount: 30 },
		});
	});
});
