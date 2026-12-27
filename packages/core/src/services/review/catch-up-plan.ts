import { Rating, State } from "ts-fsrs";

import { MS_PER_DAY } from "../../constants";
import { SECONDS_PER_REVIEW } from "../../helpers/time-estimate";
import { mulberry32 } from "../../metrics/fsrs-tools/scheduler/fuzz";
import type { CardSchedulingMeta, FSRSCardData } from "../../types";
import { getTomorrowBoundary } from "../../utils/date.utils";
import type { FSRSService } from "../fsrs/fsrs.service";

/** Minutes a day the user can choose for working off a backlog. */
export const DAILY_MINUTES_CHOICES = [10, 20, 40, 60] as const;
const DEFAULT_DAILY_MINUTES = 20;
/** More than this due at once is a backlog nobody clears in one sitting. */
const BACKLOG_MINUTES = 60;

export function reviewMinutes(cards: number): number {
	return Math.ceil((cards * SECONDS_PER_REVIEW) / 60);
}

export function reviewsInMinutes(minutes: number): number {
	return Math.floor((minutes * 60) / SECONDS_PER_REVIEW);
}

export function isBacklog(waiting: number): boolean {
	return reviewMinutes(waiting) > BACKLOG_MINUTES;
}

export interface CatchUpPlan {
	/** Chosen minutes a day; null when the user wants everything at once. */
	minutes: number | null;
	/** Reviews a day that fit into them. */
	perDay: number;
	/** Reviews left for today. */
	today: number;
	/** Every review waiting, today's share included. */
	waiting: number;
}

/**
 * The plan for a backlog, or null when today's reviews fit without one.
 * `setting` is the stored choice: null while the user has not chosen, 0 for
 * no limit. Without a limit there is still a plan while a shorter choice
 * would change something, so the user can go back to one.
 */
export function resolveCatchUpPlan(input: {
	waiting: number;
	reviewedToday: number;
	setting: number | null;
}): CatchUpPlan | null {
	const { waiting, reviewedToday, setting } = input;
	if (waiting === 0) return null;
	if (setting === 0) {
		return waiting > reviewsInMinutes(DAILY_MINUTES_CHOICES[0])
			? { minutes: null, perDay: waiting, today: waiting, waiting }
			: null;
	}
	if (setting === null && !isBacklog(waiting)) return null;
	const minutes = setting ?? DEFAULT_DAILY_MINUTES;
	const perDay = reviewsInMinutes(minutes);
	if (waiting + reviewedToday <= perDay) return null;
	return {
		minutes,
		perDay,
		today: Math.min(waiting, Math.max(0, perDay - reviewedToday)),
		waiting,
	};
}

export interface BacklogForecast {
	/** Cards waiting at the start and after each `stepDays`. */
	waiting: number[];
	stepDays: number;
	/** First day the due cards fit into the daily share; null if not in range. */
	caughtUpAfterDays: number | null;
}

/** Enough cards for a stable curve; a full collection would take seconds. */
const SAMPLE_SIZE = 600;
const FORECAST_STEPS = 6;
const STEP_DAYS = 30;

/**
 * Plays the plan forward with FSRS on a sample of the collection, scaled back
 * up: each day the best remembered due cards are reviewed and pass with their
 * retrievability. New cards are left out, as in the plan itself.
 */
export function forecastBacklog(
	cards: readonly CardSchedulingMeta[],
	perDay: number,
	fsrsService: FSRSService,
	dayStartHour: number,
	now: Date,
): BacklogForecast {
	const reviews = cards
		.filter((card) => card.fsrs.state === State.Review)
		.sort((a, b) => a.id.localeCompare(b.id));
	const stride = Math.max(1, reviews.length / SAMPLE_SIZE);
	const sample: FSRSCardData[] = [];
	for (let i = 0; Math.floor(i) < reviews.length; i += stride) {
		const card = reviews[Math.floor(i)];
		if (card) sample.push(card.fsrs);
	}
	const scale = sample.length > 0 ? reviews.length / sample.length : 1;
	const random = mulberry32(1);

	const waiting: number[] = [];
	let caughtUpAfterDays: number | null = null;
	let capacity = 0;
	// Like the queue: everything due before the next day starts.
	const firstDayEnd = getTomorrowBoundary(dayStartHour, now).getTime();
	for (let day = 0; day <= FORECAST_STEPS * STEP_DAYS; day++) {
		const today = new Date(now.getTime() + day * MS_PER_DAY);
		const dayEnd = firstDayEnd + day * MS_PER_DAY;
		const due: { index: number; r: number }[] = [];
		sample.forEach((card, index) => {
			if (new Date(card.due).getTime() < dayEnd) {
				due.push({ index, r: fsrsService.getRetrievability(card, today) });
			}
		});
		const total = due.length * scale;
		if (day % STEP_DAYS === 0) waiting.push(Math.round(total));
		if (caughtUpAfterDays === null && total <= perDay) caughtUpAfterDays = day;

		// Unused time does not carry over, only the fraction of a card.
		capacity = (capacity % 1) + perDay / scale;
		due.sort((a, b) => b.r - a.r);
		for (const { index, r } of due) {
			if (capacity < 1) break;
			const card = sample[index];
			if (!card) continue;
			capacity--;
			const passed = random() < r;
			const next = fsrsService.scheduleCard(
				card,
				passed ? Rating.Good : Rating.Again,
				today,
			);
			if (passed) {
				sample[index] = next;
				continue;
			}
			// A failed card comes back the same day and takes time again.
			capacity--;
			sample[index] = fsrsService.scheduleCard(next, Rating.Good, today);
		}
	}
	return { waiting, stepDays: STEP_DAYS, caughtUpAfterDays };
}
