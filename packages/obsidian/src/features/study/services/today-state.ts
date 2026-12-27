import { State } from "ts-fsrs";

import { MS_PER_DAY } from "@true-recall/core/constants";
import type { SessionPersistenceService } from "@true-recall/core/persistence/session/session-persistence.service";
import type { FSRSService } from "@true-recall/core/services/fsrs/fsrs.service";
import type { PresetService } from "@true-recall/core/services/notes/preset.service";
import {
	type CatchUpPlan,
	resolveCatchUpPlan,
} from "@true-recall/core/services/review/catch-up-plan";
import type {
	CardSchedulingMeta,
	TrueRecallSettings,
} from "@true-recall/core/types";
import type { SessionConfig } from "@true-recall/core/types/session-config.types";
import { getTomorrowBoundary } from "@true-recall/core/utils/date.utils";

import { filterActiveCards } from "@true-recall/obsidian/features/study/ui/review/helpers/session-helpers";

import { computeActionableSessionSnapshot } from "./actionable-session-snapshot.service";

interface TodayStateInput {
	/** Cards that can enter a session: not suspended, buried or archived. */
	activeCards: CardSchedulingMeta[];
	/** Queue of a normal session, daily limits applied. */
	queue: { due: number; new: number; learning: number };
	reviewedToday: number;
	settings: Pick<TrueRecallSettings, "rMode" | "dailyMinutes" | "dayStartHour">;
	fsrsService: Pick<FSRSService, "getReviewCards">;
	now: Date;
}

export interface TodayState {
	/** Set while the reviews waiting do not fit into the chosen time. */
	plan: CatchUpPlan | null;
	/** Cards the start button opens. */
	total: number;
	/** What the start button runs. */
	session: SessionConfig;
}

export interface TodayServices {
	settings: TrueRecallSettings;
	fsrsService: FSRSService;
	presetService: PresetService;
	sessionPersistence: SessionPersistenceService;
}

/** Today's state with its queue, straight from the card collection. */
export function computeTodayState(
	allCards: CardSchedulingMeta[],
	archivedSourceUids: ReadonlySet<string>,
	services: TodayServices,
	now: Date = new Date(),
): TodayState & { queue: TodayStateInput["queue"] } {
	const { settings, fsrsService, presetService, sessionPersistence } = services;
	const { counts } = computeActionableSessionSnapshot(
		{
			allCards,
			archivedSourceUids,
			settings,
			sessionPersistence,
			presetService,
		},
		{},
	);
	const queue = {
		due: counts.due,
		new: counts.new,
		learning: counts.learning,
	};
	const today = resolveTodayState({
		activeCards: filterActiveCards(allCards, {
			archivedSourceUids: new Set(archivedSourceUids),
		}),
		queue,
		reviewedToday: sessionPersistence.getTodayStats().reviewsCompleted,
		settings,
		fsrsService,
		now,
	});
	return { ...today, queue };
}

/** What "today" is for this user, shared by the Today screen and its command. */
export function resolveTodayState(input: TodayStateInput): TodayState {
	const { queue, settings } = input;
	const everything = queue.due + queue.new + queue.learning;
	if (settings.rMode.enabled) {
		return {
			plan: null,
			total: everything,
			session: {
				mode: "all_due",
				rModeTargetCount: settings.rMode.defaultSessionSize,
			},
		};
	}
	const plan = resolveCatchUpPlan({
		waiting: input.fsrsService.getReviewCards(
			input.activeCards,
			input.now,
			settings.dayStartHour,
		).length,
		reviewedToday: input.reviewedToday,
		setting: settings.dailyMinutes,
	});
	if (!plan || plan.minutes === null) {
		return { plan, total: everything, session: { mode: "all_due" } };
	}
	// Learning cards come first and take part of the same time.
	const total = Math.max(plan.today, queue.learning);
	return { plan, total, session: { mode: "catch_up", cardLimit: total } };
}

/** Reviews that become due between tomorrow's day start and the next one. */
export function countDueTomorrow(
	activeCards: readonly CardSchedulingMeta[],
	dayStartHour: number,
	now: Date,
): number {
	const start = getTomorrowBoundary(dayStartHour, now).getTime();
	const end = start + MS_PER_DAY;
	return activeCards.filter((card) => {
		if (card.fsrs.state !== State.Review) return false;
		const due = new Date(card.fsrs.due).getTime();
		return due >= start && due < end;
	}).length;
}
