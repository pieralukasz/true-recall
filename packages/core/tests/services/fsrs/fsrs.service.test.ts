/**
 * Tests for FSRSService - core FSRS scheduling logic
 */

import { FSRS, Rating, State } from "ts-fsrs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_FSRS_WEIGHTS } from "../../../src/constants";
import { FSRSService } from "../../../src/services/fsrs/fsrs.service";
import {
	createDefaultFSRSSettings,
	createLearningCard,
	createMixedCardQueue,
	createMockCard,
	createMockFlashcard,
	createNewCard,
	createReviewCard,
} from "../../mocks/fsrs.mocks";

describe("FSRSService", () => {
	let service: FSRSService;

	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date("2024-01-15T10:00:00Z"));
		service = new FSRSService(createDefaultFSRSSettings());
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.useRealTimers();
	});

	describe("createNewCard", () => {
		it("should create card with New state", () => {
			const card = service.createNewCard("test-id");
			expect(card.state).toBe(State.New);
		});

		it("should preserve card ID", () => {
			const card = service.createNewCard("my-unique-id");
			expect(card.id).toBe("my-unique-id");
		});

		it("should have zero reps and lapses", () => {
			const card = service.createNewCard("test-id");
			expect(card.reps).toBe(0);
			expect(card.lapses).toBe(0);
		});

		it("should have null lastReview", () => {
			const card = service.createNewCard("test-id");
			expect(card.lastReview).toBeNull();
		});

		it("should set due date to now", () => {
			const card = service.createNewCard("test-id");
			const dueDate = new Date(card.due);
			expect(dueDate.getTime()).toBe(Date.now());
		});
	});

	describe("scheduleCard", () => {
		it("should transition New → Learning on first review with Good", () => {
			const card = createNewCard("test-card");
			const result = service.scheduleCard(card, Rating.Good);

			expect(result.state).toBe(State.Learning);
			expect(result.reps).toBe(1);
		});

		it("should transition New → Learning on first review with Again", () => {
			const card = createNewCard("test-card");
			const result = service.scheduleCard(card, Rating.Again);

			expect(result.state).toBe(State.Learning);
		});

		it("should increase stability on Good rating", () => {
			const card = createLearningCard("test-card", 1);
			const initialStability = card.stability;
			const result = service.scheduleCard(card, Rating.Good);

			expect(result.stability).toBeGreaterThan(initialStability);
		});

		it("should update lastReview timestamp", () => {
			const card = createNewCard("test-card");
			expect(card.lastReview).toBeNull();

			const result = service.scheduleCard(card, Rating.Good);
			if (!result.lastReview) throw new Error("expected lastReview to be set");
			expect(new Date(result.lastReview).getTime()).toBe(Date.now());
		});

		it("should handle custom review time", () => {
			const card = createNewCard("test-card");
			const customTime = new Date("2024-01-20T15:00:00Z");

			const result = service.scheduleCard(card, Rating.Good, customTime);
			if (!result.lastReview) throw new Error("expected lastReview to be set");
			expect(new Date(result.lastReview).getTime()).toBe(customTime.getTime());
		});

		it("should handle Again rating on Review card (lapse)", () => {
			const card = createReviewCard("test-card");
			const initialLapses = card.lapses;

			const result = service.scheduleCard(card, Rating.Again);

			expect(result.state).toBe(State.Relearning);
			expect(result.lapses).toBe(initialLapses + 1);
		});

		it("should handle Easy rating on New card", () => {
			const card = createNewCard("test-card");
			const result = service.scheduleCard(card, Rating.Easy);

			// Easy on new card should fast-track to Learning or Review
			expect([State.Learning, State.Review]).toContain(result.state);
		});

		it("should handle Hard rating", () => {
			const card = createLearningCard("test-card");
			const result = service.scheduleCard(card, Rating.Hard);

			expect(result.reps).toBe(card.reps + 1);
		});

		it("should preserve card ID through scheduling", () => {
			const card = createNewCard("my-special-id");
			const result = service.scheduleCard(card, Rating.Good);

			expect(result.id).toBe("my-special-id");
		});
	});

	describe("getSchedulingPreview", () => {
		it("should return preview for all 4 ratings", () => {
			const card = createNewCard("test-card");
			const preview = service.getSchedulingPreview(card);

			expect(preview.again).toBeDefined();
			expect(preview.hard).toBeDefined();
			expect(preview.good).toBeDefined();
			expect(preview.easy).toBeDefined();
		});

		it("should have due dates in future", () => {
			const card = createNewCard("test-card");
			const preview = service.getSchedulingPreview(card);
			const now = Date.now();

			expect(preview.again.due.getTime()).toBeGreaterThanOrEqual(now);
			expect(preview.hard.due.getTime()).toBeGreaterThanOrEqual(now);
			expect(preview.good.due.getTime()).toBeGreaterThanOrEqual(now);
			expect(preview.easy.due.getTime()).toBeGreaterThanOrEqual(now);
		});

		it("should have formatted interval strings", () => {
			const card = createNewCard("test-card");
			const preview = service.getSchedulingPreview(card);

			expect(typeof preview.again.interval).toBe("string");
			expect(preview.again.interval.length).toBeGreaterThan(0);
		});

		it("reuses cached FSRS engine for identical preset settings", () => {
			const card = createNewCard("cache-card");
			const customPreset = {
				...createDefaultFSRSSettings(),
				requestRetention: 0.93,
			};

			service.getSchedulingPreview(card, customPreset);
			service.getSchedulingPreview(card, customPreset);

			const cache = (service as unknown as { fsrsCache: Map<string, unknown> })
				.fsrsCache;
			// default settings engine + one cached preset engine
			expect(cache.size).toBe(2);
		});

		it("uses the same fuzzed interval in preview and scheduling", () => {
			// Wide fuzz range (100 days ± 7) over many cards, so a match by luck
			// cannot hide a time-dependent fuzz seed.
			for (let i = 0; i < 20; i++) {
				const card = {
					...createReviewCard(`stable-fuzz-card-${i}`),
					stability: 100,
				};
				const preview = service.getSchedulingPreview(card);
				const previewDays = Math.round(
					(preview.good.due.getTime() - Date.now()) / (24 * 60 * 60 * 1000),
				);

				vi.setSystemTime(new Date(Date.now() + 90_000));
				const result = service.scheduleCard(card, Rating.Good);

				expect(result.scheduledDays).toBe(previewDays);
				expect(preview.good.interval).toBe(`${result.scheduledDays}d`);
			}
		});
	});

	describe("isDue", () => {
		it("should return true for past due dates", () => {
			const pastDue = new Date(Date.now() - 86400000); // 1 day ago
			const card = createMockCard({
				due: pastDue.toISOString(),
			});

			expect(service.isDue(card)).toBe(true);
		});

		it("should return false for future due dates", () => {
			const futureDue = new Date(Date.now() + 86400000); // 1 day from now
			const card = createMockCard({
				due: futureDue.toISOString(),
			});

			expect(service.isDue(card)).toBe(false);
		});

		it("should return true for exact now", () => {
			const card = createMockCard({
				due: new Date().toISOString(),
			});

			expect(service.isDue(card)).toBe(true);
		});

		it("should use custom 'now' parameter", () => {
			const cardDue = new Date("2024-01-15T12:00:00Z");
			const card = createMockCard({
				due: cardDue.toISOString(),
			});

			// Before due time
			const beforeTime = new Date("2024-01-15T10:00:00Z");
			expect(service.isDue(card, beforeTime)).toBe(false);

			// After due time
			const afterTime = new Date("2024-01-15T14:00:00Z");
			expect(service.isDue(card, afterTime)).toBe(true);
		});
	});

	describe("getDueCards", () => {
		it("should filter cards that are due", () => {
			const cards = createMixedCardQueue();
			const dueCards = service.getDueCards(cards);

			// Should include cards with due date <= now
			expect(dueCards.length).toBeGreaterThan(0);
			dueCards.forEach((card) => {
				expect(new Date(card.fsrs.due).getTime()).toBeLessThanOrEqual(
					Date.now(),
				);
			});
		});

		it("should return empty array when no cards are due", () => {
			const futureDue = new Date(Date.now() + 86400000 * 7);
			const cards = [
				createMockFlashcard({
					id: "future-1",
					fsrs: { due: futureDue.toISOString() },
				}),
				createMockFlashcard({
					id: "future-2",
					fsrs: { due: futureDue.toISOString() },
				}),
			];

			const dueCards = service.getDueCards(cards);
			expect(dueCards).toEqual([]);
		});

		it("should handle empty array", () => {
			const dueCards = service.getDueCards([]);
			expect(dueCards).toEqual([]);
		});
	});

	describe("getNewCards", () => {
		it("should filter cards with New state", () => {
			const cards = createMixedCardQueue();
			const newCards = service.getNewCards(cards);

			expect(newCards.length).toBe(2); // Based on createMixedCardQueue
			newCards.forEach((card) => {
				expect(card.fsrs.state).toBe(State.New);
			});
		});

		it("should respect limit parameter", () => {
			const cards = createMixedCardQueue();
			const newCards = service.getNewCards(cards, 1);

			expect(newCards.length).toBe(1);
		});

		it("should return all when limit exceeds count", () => {
			const cards = createMixedCardQueue();
			const newCards = service.getNewCards(cards, 100);

			expect(newCards.length).toBe(2);
		});

		it("should handle empty array", () => {
			const newCards = service.getNewCards([]);
			expect(newCards).toEqual([]);
		});

		it("should return empty when no new cards exist", () => {
			const cards = [
				createMockFlashcard({
					id: "review-1",
					fsrs: { state: State.Review },
				}),
				createMockFlashcard({
					id: "learning-1",
					fsrs: { state: State.Learning },
				}),
			];

			const newCards = service.getNewCards(cards);
			expect(newCards).toEqual([]);
		});
	});

	describe("getLearningCards", () => {
		it("should include Learning state cards", () => {
			const cards = createMixedCardQueue();
			const learningCards = service.getLearningCards(cards);

			const hasLearning = learningCards.some(
				(c) => c.fsrs.state === State.Learning,
			);
			expect(hasLearning).toBe(true);
		});

		it("should include Relearning state cards", () => {
			const cards = [
				createMockFlashcard({
					id: "relearning-1",
					fsrs: { state: State.Relearning },
				}),
			];

			const learningCards = service.getLearningCards(cards);
			expect(learningCards.length).toBe(1);
			expect(learningCards[0].fsrs.state).toBe(State.Relearning);
		});

		it("should not include New or Review cards", () => {
			const cards = createMixedCardQueue();
			const learningCards = service.getLearningCards(cards);

			learningCards.forEach((card) => {
				expect(card.fsrs.state).not.toBe(State.New);
				expect(card.fsrs.state).not.toBe(State.Review);
			});
		});

		it("should handle empty array", () => {
			const learningCards = service.getLearningCards([]);
			expect(learningCards).toEqual([]);
		});
	});

	describe("getReviewCards", () => {
		it("should filter Review state cards that are due", () => {
			const pastDue = new Date("2024-01-14T10:00:00Z"); // 1 day ago
			const cards = [
				createMockFlashcard({
					id: "review-due",
					fsrs: {
						state: State.Review,
						due: pastDue.toISOString(),
					},
				}),
			];

			const reviewCards = service.getReviewCards(cards);
			expect(reviewCards.length).toBe(1);
		});

		it("should not include Review cards due in future", () => {
			const futureDue = new Date("2024-01-20T10:00:00Z");
			const cards = [
				createMockFlashcard({
					id: "review-future",
					fsrs: {
						state: State.Review,
						due: futureDue.toISOString(),
					},
				}),
			];

			const reviewCards = service.getReviewCards(cards);
			expect(reviewCards.length).toBe(0);
		});

		it("should not include Learning cards even if due", () => {
			const pastDue = new Date("2024-01-14T10:00:00Z");
			const cards = [
				createMockFlashcard({
					id: "learning-due",
					fsrs: {
						state: State.Learning,
						due: pastDue.toISOString(),
					},
				}),
			];

			const reviewCards = service.getReviewCards(cards);
			expect(reviewCards.length).toBe(0);
		});

		it("should use dayStartHour parameter", () => {
			// Test that dayStartHour is used in calculation
			// Card due in the past should always be included regardless of dayStartHour
			const pastDue = new Date("2024-01-10T10:00:00Z");
			const cards = [
				createMockFlashcard({
					id: "review-1",
					fsrs: {
						state: State.Review,
						due: pastDue.toISOString(),
					},
				}),
			];

			// Past due cards should be included regardless of dayStartHour
			const reviewCards = service.getReviewCards(cards, undefined, 4);
			expect(reviewCards.length).toBe(1);
		});

		it("should handle empty array", () => {
			const reviewCards = service.getReviewCards([]);
			expect(reviewCards).toEqual([]);
		});
	});

	describe("sortByDue", () => {
		it("should sort cards by due date (earliest first)", () => {
			const cards = [
				createMockFlashcard({
					id: "later",
					fsrs: { due: new Date("2024-01-20").toISOString() },
				}),
				createMockFlashcard({
					id: "earliest",
					fsrs: { due: new Date("2024-01-10").toISOString() },
				}),
				createMockFlashcard({
					id: "middle",
					fsrs: { due: new Date("2024-01-15").toISOString() },
				}),
			];

			const sorted = service.sortByDue(cards);

			expect(sorted[0].id).toBe("earliest");
			expect(sorted[1].id).toBe("middle");
			expect(sorted[2].id).toBe("later");
		});

		it("should not mutate original array", () => {
			const cards = [
				createMockFlashcard({
					id: "later",
					fsrs: { due: new Date("2024-01-20").toISOString() },
				}),
				createMockFlashcard({
					id: "earlier",
					fsrs: { due: new Date("2024-01-10").toISOString() },
				}),
			];

			const originalFirst = cards[0].id;
			service.sortByDue(cards);

			expect(cards[0].id).toBe(originalFirst);
		});

		it("should handle empty array", () => {
			const sorted = service.sortByDue([]);
			expect(sorted).toEqual([]);
		});

		it("should handle single card", () => {
			const cards = [createMockFlashcard({ id: "only-one" })];
			const sorted = service.sortByDue(cards);

			expect(sorted.length).toBe(1);
			expect(sorted[0].id).toBe("only-one");
		});
	});

	describe("getRetrievability", () => {
		it("should return 0 for New cards", () => {
			const card = createNewCard("test-card");
			const retrievability = service.getRetrievability(card);

			expect(retrievability).toBe(0);
		});

		it("should return value between 0 and 1 for Review cards", () => {
			const card = createReviewCard("test-card");
			const retrievability = service.getRetrievability(card);

			expect(retrievability).toBeGreaterThanOrEqual(0);
			expect(retrievability).toBeLessThanOrEqual(1);
		});

		it("should decrease over time for same card", () => {
			const card = createReviewCard("test-card", 0);

			const nowRetrievability = service.getRetrievability(card);

			// 7 days later
			const laterDate = new Date(Date.now() + 7 * 86400000);
			const laterRetrievability = service.getRetrievability(card, laterDate);

			expect(laterRetrievability).toBeLessThan(nowRetrievability);
		});

		it("should handle Learning cards", () => {
			const card = createLearningCard("test-card");
			const retrievability = service.getRetrievability(card);

			// Learning cards should have some retrievability
			expect(typeof retrievability).toBe("number");
		});

		it("should reuse the result for the same card, time, and settings", () => {
			const card = createReviewCard("cached-card");
			const now = new Date();
			const spy = vi.spyOn(FSRS.prototype, "retrievability");

			const first = service.getRetrievability(card, now);
			const second = service.getRetrievability(card, now);

			expect(second).toBe(first);
			expect(spy).toHaveBeenCalledTimes(1);
		});

		it("should recompute when the same card object changes", () => {
			const card = createReviewCard("updated-card");
			const now = new Date();
			const spy = vi.spyOn(FSRS.prototype, "retrievability");

			service.getRetrievability(card, now);
			card.stability += 1;
			service.getRetrievability(card, now);

			expect(spy).toHaveBeenCalledTimes(2);
		});

		it("should recompute for a different calculation time", () => {
			const card = createReviewCard("later-card");
			const now = new Date();
			const later = new Date(now.getTime() + 60_000);
			const spy = vi.spyOn(FSRS.prototype, "retrievability");

			service.getRetrievability(card, now);
			service.getRetrievability(card, later);

			expect(spy).toHaveBeenCalledTimes(2);
		});
	});

	describe("getStats", () => {
		it("should count total cards correctly", () => {
			const cards = createMixedCardQueue();
			const stats = service.getStats(cards);

			expect(stats.total).toBe(cards.length);
		});

		it("should count new cards correctly", () => {
			const cards = createMixedCardQueue();
			const stats = service.getStats(cards);

			expect(stats.new).toBe(2); // Based on createMixedCardQueue
		});

		it("should count learning cards correctly", () => {
			const cards = createMixedCardQueue();
			const stats = service.getStats(cards);

			expect(stats.learning).toBe(1);
		});

		it("should count review cards correctly", () => {
			const cards = createMixedCardQueue();
			const stats = service.getStats(cards);

			expect(stats.review).toBe(2);
		});

		it("should count relearning cards correctly", () => {
			const cards = [
				createMockFlashcard({
					id: "relearning-1",
					fsrs: { state: State.Relearning },
				}),
			];
			const stats = service.getStats(cards);

			expect(stats.relearning).toBe(1);
		});

		it("should count due today correctly", () => {
			const cards = createMixedCardQueue();
			const stats = service.getStats(cards);

			// Due today includes new cards (due now) and past due review cards
			expect(stats.dueToday).toBeGreaterThan(0);
		});

		it("should handle empty array", () => {
			const stats = service.getStats([]);

			expect(stats.total).toBe(0);
			expect(stats.new).toBe(0);
			expect(stats.learning).toBe(0);
			expect(stats.review).toBe(0);
			expect(stats.relearning).toBe(0);
			expect(stats.dueToday).toBe(0);
		});
	});

	describe("updateSettings", () => {
		it("should update FSRS instance with new settings", () => {
			const newSettings = createDefaultFSRSSettings();
			newSettings.requestRetention = 0.8;

			service.updateSettings(newSettings);

			// Create a card and check scheduling reflects new settings
			const card = createNewCard("test-card");
			const preview = service.getSchedulingPreview(card);

			// Should not throw and should return valid preview
			expect(preview.good.interval).toBeDefined();
		});
	});

	describe("sortByRetrievability", () => {
		it("should sort cards with lowest retrievability first", () => {
			// Card reviewed long ago = lower R
			const oldCard = createMockFlashcard({
				id: "old",
				fsrs: {
					state: State.Review,
					stability: 10,
					due: new Date("2024-01-10").toISOString(),
					lastReview: new Date("2024-01-01").toISOString(),
				},
			});
			// Card reviewed recently = higher R
			const recentCard = createMockFlashcard({
				id: "recent",
				fsrs: {
					state: State.Review,
					stability: 10,
					due: new Date("2024-06-20").toISOString(),
					lastReview: new Date("2024-06-14").toISOString(),
				},
			});

			const sorted = service.sortByRetrievability([recentCard, oldCard]);

			// Old card has lower retrievability, should come first
			expect(sorted[0].id).toBe("old");
			expect(sorted[1].id).toBe("recent");
		});

		it("should handle New cards (R=0) as lowest retrievability", () => {
			const newCard = createMockFlashcard({
				id: "new",
				fsrs: { state: State.New },
			});
			const reviewCard = createMockFlashcard({
				id: "review",
				fsrs: {
					state: State.Review,
					stability: 10,
					due: new Date("2024-06-20").toISOString(),
					lastReview: new Date("2024-06-14").toISOString(),
				},
			});

			const sorted = service.sortByRetrievability([reviewCard, newCard]);

			expect(sorted[0].id).toBe("new"); // R=0 is lowest
			expect(sorted[1].id).toBe("review");
		});

		it("should not mutate original array", () => {
			const cards = [
				createMockFlashcard({
					id: "a",
					fsrs: {
						state: State.Review,
						stability: 10,
						lastReview: new Date("2024-06-14").toISOString(),
					},
				}),
				createMockFlashcard({
					id: "b",
					fsrs: {
						state: State.Review,
						stability: 5,
						lastReview: new Date("2024-06-14").toISOString(),
					},
				}),
			];
			const originalFirst = cards[0].id;
			service.sortByRetrievability(cards);
			expect(cards[0].id).toBe(originalFirst);
		});
	});

	describe("scheduleCard with presetSettings", () => {
		it("should use preset settings instead of default", () => {
			const card = createReviewCard("preset-test");

			// Default service uses retention=0.9
			const resultDefault = service.scheduleCard(card, Rating.Good);

			// Preset with lower retention = longer intervals
			const presetSettings = {
				...createDefaultFSRSSettings(),
				requestRetention: 0.8,
			};
			const resultPreset = service.scheduleCard(
				{ ...card, id: "preset-test-2" },
				Rating.Good,
				undefined,
				presetSettings,
			);

			expect(resultPreset.scheduledDays).toBeGreaterThan(
				resultDefault.scheduledDays,
			);
		});

		it("should respect preset maximumInterval", () => {
			const card = createReviewCard("preset-cap");
			const presetSettings = {
				...createDefaultFSRSSettings(),
				maximumInterval: 5,
			};

			const result = service.scheduleCard(
				card,
				Rating.Easy,
				undefined,
				presetSettings,
			);

			// With max interval 5, scheduled days should be capped
			expect(result.scheduledDays).toBeLessThanOrEqual(8); // fuzz tolerance
		});

		it("fuzzes a capped interval around the maximum, not around the uncapped one", () => {
			const preset = { ...createDefaultFSRSSettings(), maximumInterval: 60 };
			for (let i = 0; i < 20; i++) {
				const card = {
					...createReviewCard(`mature-${i}`),
					stability: 1000,
					scheduledDays: 60,
				};
				const result = service.scheduleCard(
					card,
					Rating.Good,
					undefined,
					preset,
				);
				// Fuzz range for 60 days is 60 ± 5
				expect(result.scheduledDays).toBeGreaterThanOrEqual(55);
				expect(result.scheduledDays).toBeLessThanOrEqual(60);
			}
		});

		it("rounds learning steps to whole minutes", () => {
			// Hard on the first of [1m, 10m] is their mean, 5.5 min, rounded to 6
			const result = service.scheduleCard(createNewCard("hard"), Rating.Hard);

			expect(new Date(result.due).getTime() - Date.now()).toBe(6 * 60_000);
		});

		it("drops the fraction of a learning step", () => {
			const again = (learningSteps: number[]) =>
				service.scheduleCard(
					createNewCard("fraction"),
					Rating.Again,
					undefined,
					{ ...createDefaultFSRSSettings(), learningSteps },
				);

			const oneMinute = again([1.5, 10]);
			expect(oneMinute.state).toBe(State.Learning);
			expect(new Date(oneMinute.due).getTime() - Date.now()).toBe(60_000);

			// 0.5 min becomes 0, which means no step: the card graduates
			expect(again([0.5, 10]).state).toBe(State.Review);
		});

		it("drops the fraction of a relearning step", () => {
			const result = service.scheduleCard(
				createReviewCard("relearn-fraction"),
				Rating.Again,
				undefined,
				{ ...createDefaultFSRSSettings(), relearningSteps: [7.9] },
			);

			expect(result.state).toBe(State.Relearning);
			expect(new Date(result.due).getTime() - Date.now()).toBe(7 * 60_000);
		});

		it("falls back to default weights for an unsupported weight count", () => {
			const preset = {
				...createDefaultFSRSSettings(),
				weights: new Array(20).fill(1),
				enableFuzz: false,
			};
			const card = createReviewCard("bad-weights");

			const result = service.scheduleCard(card, Rating.Good, undefined, preset);
			const expected = service.scheduleCard(card, Rating.Good, undefined, {
				...preset,
				weights: null,
			});
			expect(result).toEqual(expected);
		});

		it("keeps the initial stability at 0.1 or more for a small w0", () => {
			const weights = [0.01, ...DEFAULT_FSRS_WEIGHTS.slice(1)];
			const preset = { ...createDefaultFSRSSettings(), weights };

			for (const enableShortTerm of [true, false]) {
				const result = service.scheduleCard(
					createNewCard("small-w0"),
					Rating.Again,
					undefined,
					{ ...preset, enableShortTerm },
				);
				expect(result.stability).toBe(0.1);
			}
			expect(weights[0]).toBe(0.01);
		});

		it("caps a card graduating from learning without fuzz", () => {
			const preset = {
				...createDefaultFSRSSettings(),
				maximumInterval: 2,
				enableFuzz: false,
			};
			const result = service.scheduleCard(
				{ ...createLearningCard("graduate"), stability: 30 },
				Rating.Easy,
				undefined,
				preset,
			);

			expect(result.state).toBe(State.Review);
			expect(result.scheduledDays).toBe(2);
		});
	});

	describe("getReviewCards with dayStartHour boundary", () => {
		it("should include overdue review cards", () => {
			const now = new Date("2024-06-15T10:00:00Z");
			const cards = [
				createMockFlashcard({
					id: "overdue",
					fsrs: {
						state: State.Review,
						due: new Date("2024-06-10T10:00:00Z").toISOString(),
					},
				}),
			];

			const reviewCards = service.getReviewCards(cards, now, 4);
			expect(reviewCards.length).toBe(1);
		});

		it("should exclude cards due far in the future", () => {
			const now = new Date("2024-06-15T10:00:00Z");
			const cards = [
				createMockFlashcard({
					id: "future",
					fsrs: {
						state: State.Review,
						due: new Date("2024-06-20T10:00:00Z").toISOString(),
					},
				}),
			];

			const reviewCards = service.getReviewCards(cards, now, 4);
			expect(reviewCards.length).toBe(0);
		});

		it("should use day boundary not exact timestamp for review cards", () => {
			// Card due "tomorrow" in wall-clock terms but before the dayStartHour boundary
			// At 10 AM on June 15 with dayStartHour=4:
			// Today boundary = June 15 at 4 AM local
			// Tomorrow boundary = June 16 at 4 AM local
			// A card due June 15 at any time should be available today
			const now = new Date("2024-06-15T10:00:00Z");
			const cards = [
				createMockFlashcard({
					id: "due-today-early",
					fsrs: {
						state: State.Review,
						// Due at 6 AM local today (after today boundary, before tomorrow boundary)
						due: new Date("2024-06-15T04:00:00Z").toISOString(),
					},
				}),
			];

			const reviewCards = service.getReviewCards(cards, now, 4);
			expect(reviewCards.length).toBe(1);
		});
	});
});
