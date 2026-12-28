import {
	type Card,
	calculateLearningSteps,
	createEmptyCard,
	FSRS,
	type Grade,
	type LearningStepsResolver,
	type LearningStepsResult,
	Rating,
	type RecordLogItem,
	State,
	StrategyMode,
} from "ts-fsrs";

import { DEFAULT_FSRS_WEIGHTS } from "../../constants";
import { isLearningState } from "../../helpers/card-state";
import {
	fuzzDelta,
	hashString,
	mulberry32,
} from "../../metrics/fsrs-tools/scheduler/fuzz";
import type {
	CardSchedulingMeta,
	FSRSCardData,
	SchedulingPreview,
} from "../../types";
import { formatInterval } from "../../types";
import type { FSRSSettings } from "../../types/settings.types";
import { getTomorrowBoundary } from "../../utils";

interface RetrievabilityCacheEntry {
	settingsKey: string;
	calculatedAt: number;
	due: string;
	stability: number;
	difficulty: number;
	reps: number;
	lapses: number;
	state: State;
	lastReview: string | null;
	scheduledDays: number;
	learningStep: number;
	value: number;
}

const MS_PER_DAY_LOCAL = 24 * 60 * 60 * 1000;

/** ts-fsrs card plus our card id, which seeds interval fuzz. */
type CardWithId = Card & { cid: string };

/**
 * Seed interval fuzz with card id + reps, as ts-fsrs 5's
 * GenSeedStrategyWithCardId did. ts-fsrs 6 removed that strategy and seeds
 * its FSRS-6 scheduler with the review time, so the fuzzed interval shown on
 * a rating button would differ from the one the card gets a moment later.
 *
 * Uses ts-fsrs internals (getScheduler, _seed). The test "uses the same
 * fuzzed interval in preview and scheduling" fails if they change.
 */
function seedFuzzWithCardId(fsrs: FSRS): void {
	const internals = fsrs as unknown as {
		getScheduler(card: CardWithId, now: Date): { _seed?: string };
	};
	const getScheduler = internals.getScheduler.bind(fsrs);
	internals.getScheduler = (card, now) => {
		const scheduler = getScheduler(card, now);
		// reps + 1: the scheduler counts the review it is about to score
		scheduler._seed = `${card.cid}${card.reps + 1}`;
		return scheduler;
	};
}

/**
 * Cap the model's interval at maximum_interval before fuzz, as ts-fsrs 5 did.
 * ts-fsrs 6 caps only after fuzz, and the fuzz range is computed from the
 * uncapped interval: with a 60-day maximum a mature card's fuzzed interval
 * could drop to a few days, and with fuzz off a card graduating from
 * (re)learning could exceed the maximum. Guarded by the "fuzzes a capped
 * interval" and "caps a card graduating" tests.
 */
function capIntervalBeforeFuzz(fsrs: FSRS): void {
	const { algorithm } = fsrs.model;
	const nextInterval = algorithm.next_interval.bind(algorithm);
	const { maximum_interval } = fsrs.parameters;
	algorithm.next_interval = (stability, retention) =>
		Math.min(nextInterval(stability, retention), maximum_interval);
}

/**
 * Keep the initial stability at 0.1 or more, as ts-fsrs 5 did. ts-fsrs 6 uses
 * the raw weight (down to 0.001), so weights with a small w0 would schedule
 * cards first rated Again on shorter intervals. The weights stay unchanged.
 */
export function floorInitialStability(fsrs: FSRS): FSRS {
	const { algorithm } = fsrs.model;
	const initStability = algorithm.init_stability.bind(algorithm);
	algorithm.init_stability = (grade) => Math.max(initStability(grade), 0.1);
	return fsrs;
}

/**
 * Cap the first Review interval (graduation from New/Learning) at `maxDays`.
 * Only due and scheduled_days change: stability and difficulty stay what FSRS
 * computed, so the next review at the capped date simply finds a high
 * retrievability and grows stability as usual.
 *
 * Replacing the interval also drops ts-fsrs's fuzz, so with `fuzzSeed` the
 * capped interval is spread over [cap - fuzzDelta(cap), cap] (never above the
 * cap), deterministically per seed. Without it every card graduated on one
 * day would come due on exactly the same day.
 */
export function capFirstInterval(
	previousState: State,
	next: Card,
	now: Date,
	maxDays: number | null | undefined,
	fuzzSeed?: string,
): Card {
	if (!maxDays || maxDays <= 0) return next;
	if (previousState !== State.New && previousState !== State.Learning) {
		return next;
	}
	if (next.state !== State.Review || next.scheduled_days <= maxDays) {
		return next;
	}
	let days = maxDays;
	if (fuzzSeed !== undefined) {
		const lower = Math.max(1, Math.round(maxDays - fuzzDelta(maxDays)));
		const random = mulberry32(hashString(`${fuzzSeed}:first-interval`));
		days = lower + Math.floor(random() * (maxDays - lower + 1));
	}
	return {
		...next,
		scheduled_days: days,
		due: new Date(now.getTime() + days * MS_PER_DAY_LOCAL),
	};
}

/**
 * Longest interval an answer may give a card in `previousState`: the preset's
 * maximum, or the first-interval cap while the card is graduating.
 */
export function maxIntervalDays(
	previousState: State,
	settings: Pick<FSRSSettings, "maximumInterval" | "firstIntervalMax">,
): number {
	const { maximumInterval, firstIntervalMax } = settings;
	const graduates =
		previousState === State.New || previousState === State.Learning;
	return graduates && firstIntervalMax && firstIntervalMax > 0
		? Math.min(maximumInterval, firstIntervalMax)
		: maximumInterval;
}

/**
 * Round learning steps to whole minutes, as ts-fsrs 5 did. ts-fsrs 6 keeps
 * seconds: Hard between 1m and 10m steps became 5.5 min instead of 6, and a
 * step that used to round up to a full day no longer graduated the card.
 */
const wholeMinuteLearningSteps: LearningStepsResolver = (
	config,
	state,
	learningStep,
) => {
	const steps = calculateLearningSteps(config, state, learningStep);
	const rounded: LearningStepsResult = {};
	for (const grade of [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy]) {
		const step = steps[grade];
		if (step) {
			rounded[grade] = {
				...step,
				scheduledMinutes: Math.round(step.scheduledMinutes),
			};
		}
	}
	return rounded;
};

/**
 * Weights ts-fsrs accepts (17, 19 or 21 values). Any other length falls back
 * to the defaults, as in ts-fsrs 5; ts-fsrs 6 throws, which would stop the
 * plugin from loading on corrupted settings.
 */
export function usableWeights(
	weights: readonly number[] | null | undefined,
): readonly number[] {
	return weights && [17, 19, 21].includes(weights.length)
		? weights
		: DEFAULT_FSRS_WEIGHTS;
}

/**
 * Unfuzzed review interval for a stability under the instance's retention and
 * maximum interval (ts-fsrs 5's FSRS.next_interval with fuzz off).
 */
export function intervalForStability(fsrs: FSRS, stability: number): number {
	const { request_retention, maximum_interval } = fsrs.parameters;
	return Math.min(
		fsrs.model.algorithm.next_interval(stability, request_retention),
		maximum_interval,
	);
}

export class FSRSService {
	private fsrs: FSRS;
	private readonly fsrsCache = new Map<string, FSRS>();
	private readonly settingsKeyCache = new WeakMap<FSRSSettings, string>();
	private readonly retrievabilityCache = new WeakMap<
		FSRSCardData,
		RetrievabilityCacheEntry[]
	>();
	private defaultSettingsKey: string;
	private defaultSettings: FSRSSettings;
	private static readonly MAX_CACHE_SIZE = 64;
	private static readonly MAX_RETRIEVABILITY_POLICIES_PER_CARD = 8;

	constructor(settings: FSRSSettings) {
		this.defaultSettings = settings;
		this.defaultSettingsKey = this.getSettingsKey(settings);
		this.fsrs = this.getOrCreateFSRS(settings);
	}

	private createFSRS(settings: FSRSSettings): FSRS {
		// Convert minutes to step format (e.g., [1, 10] -> ["1m", "10m"]).
		// ts-fsrs 5 dropped the fraction of a step; ts-fsrs 6 would keep it.
		const toStep = (minutes: number) => `${Math.trunc(minutes)}m` as const;
		const learningSteps = settings.learningSteps.map(toStep);
		const relearningSteps = settings.relearningSteps.map(toStep);

		const fsrs = new FSRS({
			request_retention: settings.requestRetention,
			maximum_interval: settings.maximumInterval,
			w: usableWeights(settings.weights),
			enable_short_term: settings.enableShortTerm,
			learning_steps: learningSteps,
			relearning_steps: relearningSteps,
			enable_fuzz: settings.enableFuzz,
		});
		fsrs.useStrategy(StrategyMode.LEARNING_STEPS, wholeMinuteLearningSteps);
		seedFuzzWithCardId(fsrs);
		capIntervalBeforeFuzz(fsrs);
		floorInitialStability(fsrs);
		return fsrs;
	}

	private getSettingsKey(settings: FSRSSettings): string {
		const cached = Object.isFrozen(settings)
			? this.settingsKeyCache.get(settings)
			: undefined;
		if (cached) return cached;

		const weights = settings.weights ? settings.weights.join(",") : "default";
		// firstIntervalMax is applied after ts-fsrs, so it is not part of the
		// FSRS instance key.
		const learning = settings.learningSteps.join(",");
		const relearning = settings.relearningSteps.join(",");
		const key = [
			settings.requestRetention,
			settings.maximumInterval,
			weights,
			settings.enableFuzz ? 1 : 0,
			learning,
			relearning,
			settings.enableShortTerm ? 1 : 0,
		].join("|");
		if (Object.isFrozen(settings)) this.settingsKeyCache.set(settings, key);
		return key;
	}

	private getOrCreateFSRS(settings: FSRSSettings): FSRS {
		const key = this.getSettingsKey(settings);
		const cached = this.fsrsCache.get(key);
		if (cached) return cached;

		const created = this.createFSRS(settings);
		this.fsrsCache.set(key, created);
		if (this.fsrsCache.size > FSRSService.MAX_CACHE_SIZE) {
			for (const oldestKey of this.fsrsCache.keys()) {
				this.fsrsCache.delete(oldestKey);
				break;
			}
		}
		return created;
	}

	private resolveFSRS(presetSettings?: FSRSSettings): FSRS {
		if (!presetSettings) return this.fsrs;
		return this.getOrCreateFSRS(presetSettings);
	}

	private isRetrievabilityCacheHit(
		entry: RetrievabilityCacheEntry,
		card: FSRSCardData,
		settingsKey: string,
		calculatedAt: number,
	): boolean {
		return (
			entry.settingsKey === settingsKey &&
			entry.calculatedAt === calculatedAt &&
			entry.due === card.due &&
			entry.stability === card.stability &&
			entry.difficulty === card.difficulty &&
			entry.reps === card.reps &&
			entry.lapses === card.lapses &&
			entry.state === card.state &&
			entry.lastReview === card.lastReview &&
			entry.scheduledDays === card.scheduledDays &&
			entry.learningStep === card.learningStep
		);
	}

	private cacheRetrievability(
		card: FSRSCardData,
		settingsKey: string,
		calculatedAt: number,
		value: number,
	): void {
		let entries = this.retrievabilityCache.get(card);
		if (!entries) {
			entries = [];
			this.retrievabilityCache.set(card, entries);
		}

		const next: RetrievabilityCacheEntry = {
			settingsKey,
			calculatedAt,
			due: card.due,
			stability: card.stability,
			difficulty: card.difficulty,
			reps: card.reps,
			lapses: card.lapses,
			state: card.state,
			lastReview: card.lastReview,
			scheduledDays: card.scheduledDays,
			learningStep: card.learningStep,
			value,
		};
		const existingIndex = entries.findIndex(
			(entry) => entry.settingsKey === settingsKey,
		);
		if (existingIndex >= 0) {
			entries[existingIndex] = next;
			return;
		}

		entries.push(next);
		if (entries.length > FSRSService.MAX_RETRIEVABILITY_POLICIES_PER_CARD) {
			entries.shift();
		}
	}

	updateSettings(settings: FSRSSettings): void {
		const key = this.getSettingsKey(settings);
		this.defaultSettings = settings;
		if (key === this.defaultSettingsKey) return;
		this.defaultSettingsKey = key;
		this.fsrs = this.getOrCreateFSRS(settings);
	}

	createNewCard(id: string): FSRSCardData {
		const emptyCard = createEmptyCard();
		return {
			id,
			due: emptyCard.due.toISOString(),
			stability: emptyCard.stability,
			difficulty: emptyCard.difficulty,
			reps: emptyCard.reps,
			lapses: emptyCard.lapses,
			state: emptyCard.state,
			lastReview: emptyCard.last_review?.toISOString() ?? null,
			scheduledDays: emptyCard.scheduled_days,
			learningStep: emptyCard.learning_steps,
		};
	}

	private toCard(data: FSRSCardData): CardWithId {
		return {
			cid: data.id,
			due: new Date(data.due),
			stability: data.stability,
			difficulty: data.difficulty,
			scheduled_days: data.scheduledDays,
			reps: data.reps,
			lapses: data.lapses,
			state: data.state,
			last_review: data.lastReview ? new Date(data.lastReview) : undefined,
			learning_steps: data.learningStep,
		};
	}

	private fromCard(card: Card, id: string): FSRSCardData {
		return {
			id,
			due: card.due.toISOString(),
			stability: card.stability,
			difficulty: card.difficulty,
			reps: card.reps,
			lapses: card.lapses,
			state: card.state,
			lastReview: card.last_review?.toISOString() ?? null,
			scheduledDays: card.scheduled_days,
			learningStep: card.learning_steps,
		};
	}

	scheduleCard(
		cardData: FSRSCardData,
		rating: Grade,
		reviewTime?: Date,
		presetSettings?: FSRSSettings,
	): FSRSCardData {
		const card = this.toCard(cardData);
		const now = reviewTime ?? new Date();
		const fsrs = this.resolveFSRS(presetSettings);

		const result = fsrs.next(card, now, rating);
		const effective = presetSettings ?? this.defaultSettings;
		const capped = capFirstInterval(
			cardData.state,
			result.card,
			now,
			effective.firstIntervalMax,
			effective.enableFuzz ? cardData.id : undefined,
		);
		return this.fromCard(capped, cardData.id);
	}

	getSchedulingPreview(
		cardData: FSRSCardData,
		presetSettings?: FSRSSettings,
	): SchedulingPreview {
		const card = this.toCard(cardData);
		const now = new Date();
		const fsrs = this.resolveFSRS(presetSettings);

		const repeated = fsrs.repeat(card, now);
		const effective = presetSettings ?? this.defaultSettings;
		const fuzzSeed = effective.enableFuzz ? cardData.id : undefined;
		const capItem = (item: RecordLogItem): RecordLogItem => ({
			...item,
			card: capFirstInterval(
				cardData.state,
				item.card,
				now,
				effective.firstIntervalMax,
				fuzzSeed,
			),
		});
		const result = {
			[Rating.Again]: capItem(repeated[Rating.Again]),
			[Rating.Hard]: capItem(repeated[Rating.Hard]),
			[Rating.Good]: capItem(repeated[Rating.Good]),
			[Rating.Easy]: capItem(repeated[Rating.Easy]),
		};

		return {
			again: {
				due: result[Rating.Again].card.due,
				interval: this.formatScheduleInterval(result[Rating.Again]),
			},
			hard: {
				due: result[Rating.Hard].card.due,
				interval: this.formatScheduleInterval(result[Rating.Hard]),
			},
			good: {
				due: result[Rating.Good].card.due,
				interval: this.formatScheduleInterval(result[Rating.Good]),
			},
			easy: {
				due: result[Rating.Easy].card.due,
				interval: this.formatScheduleInterval(result[Rating.Easy]),
			},
		};
	}

	private formatScheduleInterval(recordLogItem: RecordLogItem): string {
		const card = recordLogItem.card;
		const now = new Date();
		const diffMs = card.due.getTime() - now.getTime();
		const diffMinutes = diffMs / (1000 * 60);
		return formatInterval(diffMinutes);
	}

	isDue(cardData: FSRSCardData, now?: Date): boolean {
		const dueDate = new Date(cardData.due);
		const currentTime = now ?? new Date();
		return dueDate <= currentTime;
	}

	getDueCards(cards: CardSchedulingMeta[], now?: Date): CardSchedulingMeta[] {
		const currentTimestamp = (now ?? new Date()).getTime();
		return cards.filter(
			(card) => new Date(card.fsrs.due).getTime() <= currentTimestamp,
		);
	}

	getNewCards(
		cards: CardSchedulingMeta[],
		limit?: number,
	): CardSchedulingMeta[] {
		const newCards = cards.filter((card) => card.fsrs.state === State.New);
		return limit !== undefined ? newCards.slice(0, limit) : newCards;
	}

	getLearningCards(cards: CardSchedulingMeta[]): CardSchedulingMeta[] {
		return cards.filter((card) => isLearningState(card.fsrs.state));
	}

	/**
	 * Uses day-based scheduling like Anki: all review cards due "today" are available
	 * after the dayStartHour cutoff, regardless of exact time
	 */
	getReviewCards(
		cards: CardSchedulingMeta[],
		now?: Date,
		dayStartHour = 4,
	): CardSchedulingMeta[] {
		const tomorrowBoundary = getTomorrowBoundary(dayStartHour, now);

		return cards.filter((card) => {
			if (card.fsrs.state !== State.Review) return false;
			const dueDate = new Date(card.fsrs.due);
			return dueDate < tomorrowBoundary;
		});
	}

	sortByDue(cards: CardSchedulingMeta[]): CardSchedulingMeta[] {
		return [...cards].sort((a, b) => {
			const dateA = new Date(a.fsrs.due);
			const dateB = new Date(b.fsrs.due);
			return dateA.getTime() - dateB.getTime();
		});
	}

	/** Sort cards by retrievability (lowest R first - most at risk of forgetting) */
	sortByRetrievability(
		cards: CardSchedulingMeta[],
		now?: Date,
		presetSettings?: FSRSSettings,
	): CardSchedulingMeta[] {
		const currentTime = now ?? new Date();

		// Single pass: compute R for all cards
		const retrievabilityMap = new Map<string, number>();
		for (const card of cards) {
			const r = this.getRetrievability(card.fsrs, currentTime, presetSettings);
			retrievabilityMap.set(card.id, r);
		}

		return [...cards].sort((a, b) => {
			const rA = retrievabilityMap.get(a.id) ?? 0;
			const rB = retrievabilityMap.get(b.id) ?? 0;
			return rA - rB; // Lowest R first
		});
	}

	/** Returns probability of recall (0-1) */
	getRetrievability(
		cardData: FSRSCardData,
		now?: Date,
		presetSettings?: FSRSSettings,
	): number {
		if (cardData.state === State.New) {
			return 0;
		}

		const currentTime = now ?? new Date();
		const calculatedAt = currentTime.getTime();
		const settingsKey = presetSettings
			? this.getSettingsKey(presetSettings)
			: this.defaultSettingsKey;
		const cached = this.retrievabilityCache
			.get(cardData)
			?.find((entry) =>
				this.isRetrievabilityCacheHit(
					entry,
					cardData,
					settingsKey,
					calculatedAt,
				),
			);
		if (cached) return cached.value;

		const card = this.toCard(cardData);
		const fsrs = this.resolveFSRS(presetSettings);
		const value = fsrs.retrievability(card, currentTime);
		this.cacheRetrievability(cardData, settingsKey, calculatedAt, value);
		return value;
	}

	getStats(
		cards: CardSchedulingMeta[],
		dayStartHour = 4,
	): {
		total: number;
		new: number;
		learning: number;
		review: number;
		relearning: number;
		dueToday: number;
	} {
		const now = new Date();
		const tomorrowBoundary = getTomorrowBoundary(dayStartHour, now);
		const nowTime = now.getTime();

		const stats = {
			total: cards.length,
			new: 0,
			learning: 0,
			review: 0,
			relearning: 0,
			dueToday: 0,
		};

		for (const c of cards) {
			switch (c.fsrs.state) {
				case State.New:
					stats.new++;
					break;
				case State.Learning:
					stats.learning++;
					break;
				case State.Review:
					stats.review++;
					break;
				case State.Relearning:
					stats.relearning++;
					break;
			}

			// Learning/Relearning: exact timestamp; Review: day-based boundary
			const dueTime = new Date(c.fsrs.due).getTime();
			if (isLearningState(c.fsrs.state)) {
				if (dueTime <= nowTime) stats.dueToday++;
			} else if (c.fsrs.state === State.Review) {
				if (dueTime < tomorrowBoundary.getTime()) stats.dueToday++;
			}
		}

		return stats;
	}
}
