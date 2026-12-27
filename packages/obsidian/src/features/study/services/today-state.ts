import { State } from "ts-fsrs";

import { MS_PER_DAY } from "@true-recall/core/constants";
import type { SessionPersistenceService } from "@true-recall/core/persistence/session/session-persistence.service";
import type { FSRSService } from "@true-recall/core/services/fsrs/fsrs.service";
import type { PresetService } from "@true-recall/core/services/notes/preset.service";
import {
	type CatchUpPlan,
	isBacklog,
	resolveCatchUpPlan,
} from "@true-recall/core/services/review/catch-up-plan";
import type {
	CardSchedulingMeta,
	TrueRecallSettings,
} from "@true-recall/core/types";
import type { SessionFilters } from "@true-recall/core/types/review-session.types";
import type { SessionConfig } from "@true-recall/core/types/session-config.types";
import { getTomorrowBoundary } from "@true-recall/core/utils/date.utils";

import { filterActiveCards } from "@true-recall/obsidian/features/study/ui/review/helpers/session-helpers";

import { computeActionableSessionSnapshot } from "./actionable-session-snapshot.service";

export interface TodayServices {
	settings: TrueRecallSettings;
	fsrsService: FSRSService;
	presetService: PresetService;
	sessionPersistence: SessionPersistenceService;
}

export interface TodayState {
	/** Set while the reviews waiting do not fit into the chosen time. */
	plan: CatchUpPlan | null;
	/** Cards the start button opens. */
	total: number;
	/** The same cards by kind. */
	queue: { due: number; new: number; learning: number };
	/** What the start button runs. */
	session: SessionConfig;
}

/**
 * What "today" is for this user. The Today screen, its command and the status
 * bar share it, and every number is counted from the queue a session would
 * build, so they cannot promise cards that the session does not have.
 */
export function computeTodayState(
	allCards: CardSchedulingMeta[],
	archivedSourceUids: ReadonlySet<string>,
	services: TodayServices,
	now: Date = new Date(),
): TodayState {
	// Read by name: the plugin itself is passed in, and its services are getters.
	const { settings, fsrsService, presetService, sessionPersistence } = services;
	const activeCards = filterActiveCards(allCards, {
		archivedSourceUids: new Set(archivedSourceUids),
	});
	const count = (filters: SessionFilters) =>
		computeActionableSessionSnapshot(
			{
				allCards,
				archivedSourceUids,
				settings,
				fsrsService,
				presetService,
				sessionPersistence,
			},
			filters,
			{ activeCards, now },
		).counts;
	const wholeQueue = (
		filters: SessionFilters,
		session: SessionConfig,
	): TodayState => {
		const { due, new: newCards, learning } = count(filters);
		return {
			plan: null,
			total: due + newCards + learning,
			queue: { due, new: newCards, learning },
			session,
		};
	};

	if (settings.rMode.enabled) {
		const rModeTargetCount = settings.rMode.defaultSessionSize;
		return wholeQueue(
			{ schedulingMode: "retrievability", rModeTargetCount },
			{ mode: "all_due", rModeTargetCount },
		);
	}

	const backlog = count({ schedulingMode: "catch-up" });
	const plan = resolveCatchUpPlan({
		waiting: backlog.due,
		reviewedToday: sessionPersistence.getTodayStats().reviewsCompleted,
		setting: settings.dailyMinutes,
	});
	if (!plan || plan.minutes === null) {
		const ordinary = wholeQueue({ schedulingMode: "due" }, { mode: "all_due" });
		// "All" means every review, so a daily limit of a preset must not cut it.
		const isCut =
			settings.dailyMinutes === 0 &&
			count({ schedulingMode: "due", ignoreDailyLimits: true }).due >
				ordinary.queue.due;
		if (!isCut && !isBacklog(backlog.due)) return { ...ordinary, plan };
	}

	const { learning } = backlog;
	// Learning cards come first and take part of the same time.
	const due =
		plan && plan.minutes !== null
			? Math.max(0, plan.today - learning)
			: backlog.due;
	return {
		plan,
		total: learning + due,
		queue: { due, new: 0, learning },
		session: {
			mode: "catch_up",
			untilReviewed: plan && plan.minutes !== null ? plan.perDay : undefined,
		},
	};
}

/** Cards the daily sessions can use: temporary decks keep theirs to themselves. */
export function withoutReservedCards(
	cards: readonly CardSchedulingMeta[],
	settings: Pick<TrueRecallSettings, "temporaryCustomStudyDecks">,
): CardSchedulingMeta[] {
	const reserved = new Set(
		settings.temporaryCustomStudyDecks.flatMap((deck) => deck.cardIds),
	);
	return cards.filter((card) => !reserved.has(card.id));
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
