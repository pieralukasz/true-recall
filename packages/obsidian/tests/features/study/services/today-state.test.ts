import { State } from "ts-fsrs";
import { describe, expect, it } from "vitest";

import { DEFAULT_SETTINGS, MS_PER_DAY } from "@true-recall/core/constants";
import type { SessionPersistenceService } from "@true-recall/core/persistence/session/session-persistence.service";
import { FSRSService } from "@true-recall/core/services/fsrs/fsrs.service";
import type { PresetService } from "@true-recall/core/services/notes/preset.service";
import { SessionService } from "@true-recall/core/services/review/session.service";
import type {
	CardSchedulingMeta,
	TrueRecallSettings,
} from "@true-recall/core/types";
import {
	filtersFromViewState,
	filtersToViewState,
} from "@true-recall/core/types/review-session.types";

import { computeActionableSessionSnapshot } from "@true-recall/obsidian/features/study/services/actionable-session-snapshot.service";
import { createReviewSessionKey } from "@true-recall/obsidian/features/study/services/review-session-key";
import {
	computeTodayState,
	type TodayState,
} from "@true-recall/obsidian/features/study/services/today-state";

import {
	createDefaultFSRSSettings,
	createMockFlashcard,
} from "../../../../../core/tests/mocks/fsrs.mocks";

function cards(
	count: number,
	state: State,
	dueInDays = -1,
	extra: { suspended?: boolean } = {},
): CardSchedulingMeta[] {
	return Array.from({ length: count }, (_, i) =>
		createMockFlashcard({
			id: `${state}-${dueInDays}-${i}`,
			fsrs: {
				state,
				due: new Date(Date.now() + dueInDays * MS_PER_DAY).toISOString(),
				lastReview: new Date(Date.now() - 20 * MS_PER_DAY).toISOString(),
				stability: state === State.New ? 0 : 10,
				difficulty: 5,
				...extra,
			},
		}),
	);
}

function setup(settings: Partial<TrueRecallSettings> = {}) {
	const preset = {
		id: "default",
		name: "Default",
		newCardsPerDay: 20,
		reviewsPerDay: 200,
		requestRetention: 0.9,
	};
	const day = { reviewed: 0 };
	const services = {
		settings: { ...DEFAULT_SETTINGS, ...settings },
		fsrsService: new FSRSService(createDefaultFSRSSettings()),
		sessionPersistence: {
			getTodayStats: () => ({ reviewsCompleted: day.reviewed }),
			getReviewedToday: () => new Set<string>(),
			getNewCardsStudiedToday: () => 0,
			getReviewCardsCompletedToday: () => 0,
			getTodayProgressByPreset: () => new Map(),
		} as unknown as SessionPersistenceService,
		presetService: {
			getPresets: () => [preset],
			getDefaultPreset: () => preset,
			resolvePresetForCard: () => preset,
			toFSRSSettings: () => createDefaultFSRSSettings(),
		} as unknown as PresetService,
	};
	return {
		day,
		today: (all: CardSchedulingMeta[]) =>
			// Like the plugin: services come from its prototype.
			computeTodayState(all, new Set(), Object.create(services)),
		/** Cards in the session that "Start review" opens, or a restored tab. */
		sessionSize: (all: CardSchedulingMeta[], state: TodayState) => {
			const filters = new SessionService().resolveFilters(state.session, {
				ignoreDailyLimitsForNoteStudy: false,
				rModeEnabled: services.settings.rMode.enabled,
			});
			return computeActionableSessionSnapshot(
				{ ...services, allCards: all, archivedSourceUids: new Set() },
				filtersFromViewState(filtersToViewState(filters)),
			).queueLength;
		},
	};
}

const temporaryDeck = (all: CardSchedulingMeta[]) =>
	({ id: "deck", cardIds: all.map((card) => card.id) }) as never;
const rMode = {
	...DEFAULT_SETTINGS.rMode,
	enabled: true,
	defaultSessionSize: 30,
};

describe("computeTodayState", () => {
	const learning = cards(3, State.Learning);
	const backlog = cards(1_000, State.Review);

	it.each<[string, CardSchedulingMeta[], Partial<TrueRecallSettings>, number]>([
		[
			"an ordinary day",
			[...cards(40, State.Review), ...cards(30, State.New), ...learning],
			{},
			63,
		],
		["a backlog", [...backlog, ...cards(30, State.New), ...learning], {}, 150],
		["a backlog without a limit", backlog, { dailyMinutes: 0 }, 1_000],
		[
			"all reviews despite a preset limit of 200",
			[...cards(300, State.Review), ...cards(30, State.New)],
			{ dailyMinutes: 0 },
			300,
		],
		[
			"no limit on an ordinary day",
			[...cards(100, State.Review), ...cards(30, State.New)],
			{ dailyMinutes: 0 },
			120,
		],
		["r-mode with nothing due yet", cards(90, State.Review, 5), { rMode }, 30],
		[
			"cards reserved by a temporary deck",
			backlog,
			{ temporaryCustomStudyDecks: [temporaryDeck(backlog)] },
			0,
		],
		[
			"suspended cards",
			cards(1_000, State.Review, -1, { suspended: true }),
			{},
			0,
		],
	])("promises what the session opens: %s", (_label, all, settings, size) => {
		const { today, sessionSize } = setup(settings);
		const state = today(all);
		const { due, new: newCards, learning: steps } = state.queue;
		expect(state.total).toBe(size);
		expect(due + newCards + steps).toBe(size);
		expect(sessionSize(all, state)).toBe(size);
	});

	it("continues a restored session where the day stopped", () => {
		const { day, today, sessionSize } = setup();
		const started = today(backlog);
		day.reviewed = 100;
		expect(sessionSize(backlog, started)).toBe(50);
		expect(today(backlog).total).toBe(50);
		// Same plan, same session; another plan is another session.
		const key = (state: TodayState) =>
			createReviewSessionKey(state.session, []);
		expect(key(today(backlog))).toBe(key(started));
		expect(key(setup({ dailyMinutes: 10 }).today(backlog))).not.toBe(
			key(started),
		);
	});

	it("lets the user go back from no limit to a time per day", () => {
		const { plan } = setup({ dailyMinutes: 0 }).today(cards(300, State.Review));
		expect(plan?.minutes).toBeNull();
	});

	it("is done after the share, except for running learning steps", () => {
		const { day, today, sessionSize } = setup();
		day.reviewed = 150;
		expect(today(backlog).total).toBe(0);
		const all = [...backlog, ...learning];
		expect(today(all).total).toBe(3);
		expect(sessionSize(all, today(all))).toBe(3);
	});
});
