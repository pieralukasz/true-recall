import type { DailyAnswers, ExtendedDailyStats } from "../../../../types";
import { formatLocalDate, getTodayBoundary } from "../../../../utils";
import type { SqliteDatabase } from "../../SqliteDatabase";
import { notPreviewSql, sqlPlaceholders } from "../../sql-utils";
import { toUtcIsoDayRange } from "./date-utils";

export class DailyProgressQueryActions {
	constructor(private db: SqliteDatabase) {}

	getAllDailyStats(): Record<string, ExtendedDailyStats> {
		const rows = this.db.query<{
			date: string;
			reviewsCompleted: number;
			newCardsStudied: number;
			totalTimeMs: number;
			again: number;
			hard: number;
			good: number;
			easy: number;
			newCards: number;
			learningCards: number;
			reviewCards: number;
			reviewed_card_ids: string | null;
		}>(`
            SELECT
                ds.date,
                ds.reviews_completed as reviewsCompleted,
                ds.new_cards_studied as newCardsStudied,
                ds.total_time_ms as totalTimeMs,
                ds.again_count as again,
                ds.hard_count as hard,
                ds.good_count as good,
                ds.easy_count as easy,
                ds.new_cards as newCards,
                ds.learning_cards as learningCards,
                ds.review_cards as reviewCards,
                GROUP_CONCAT(drc.card_id) as reviewed_card_ids
            FROM daily_stats ds
            LEFT JOIN daily_reviewed_cards drc ON ds.date = drc.date
            GROUP BY ds.date
            ORDER BY ds.date
        `);

		const stats: Record<string, ExtendedDailyStats> = {};
		for (const row of rows) {
			stats[row.date] = {
				date: row.date,
				reviewsCompleted: row.reviewsCompleted,
				newCardsStudied: row.newCardsStudied,
				totalTimeMs: row.totalTimeMs,
				again: row.again,
				hard: row.hard,
				good: row.good,
				easy: row.easy,
				newCards: row.newCards,
				learningCards: row.learningCards,
				reviewCards: row.reviewCards,
				reviewedCardIds: row.reviewed_card_ids
					? row.reviewed_card_ids.split(",")
					: [],
			};
		}

		return stats;
	}

	getAllDailyStatsSummary(): Record<string, ExtendedDailyStats> {
		const rows = this.db.query<{
			date: string;
			reviewsCompleted: number;
			newCardsStudied: number;
			totalTimeMs: number;
			again: number;
			hard: number;
			good: number;
			easy: number;
			newCards: number;
			learningCards: number;
			reviewCards: number;
		}>(`
            SELECT
                date,
                reviews_completed as reviewsCompleted,
                new_cards_studied as newCardsStudied,
                total_time_ms as totalTimeMs,
                again_count as again,
                hard_count as hard,
                good_count as good,
                easy_count as easy,
                new_cards as newCards,
                learning_cards as learningCards,
                review_cards as reviewCards
            FROM daily_stats
            ORDER BY date
        `);

		const stats: Record<string, ExtendedDailyStats> = {};
		for (const row of rows) {
			stats[row.date] = {
				date: row.date,
				reviewsCompleted: row.reviewsCompleted,
				newCardsStudied: row.newCardsStudied,
				totalTimeMs: row.totalTimeMs,
				again: row.again,
				hard: row.hard,
				good: row.good,
				easy: row.easy,
				newCards: row.newCards,
				learningCards: row.learningCards,
				reviewCards: row.reviewCards,
				reviewedCardIds: [],
			};
		}

		return stats;
	}

	getDailyStatsFromReviewLog(
		startDate: string,
		endDate: string,
		opts?: { presetNames?: string[]; excludeSourceUids?: string[] },
	): ExtendedDailyStats[] {
		const excludeUids = opts?.excludeSourceUids ?? [];
		const presetNames = opts?.presetNames ?? null;
		const { startIso, endExclusiveIso } = toUtcIsoDayRange(startDate, endDate);

		let excludeClause = "";
		const params: (string | number | null)[] = [];

		if (excludeUids.length > 0) {
			excludeClause = `AND c.source_uid NOT IN (${sqlPlaceholders(excludeUids.length)})`;
			params.push(...excludeUids);
		}

		let presetClause = "";
		if (presetNames !== null && presetNames.length > 0) {
			presetClause = `AND COALESCE(r.preset_name, 'Default') IN (${sqlPlaceholders(presetNames.length)})`;
			params.push(...presetNames);
		}

		params.push(startIso, endExclusiveIso);

		const rows = this.db.query<{
			date: string;
			reviewsCompleted: number;
			newCardsStudied: number;
			totalTimeMs: number;
			again: number;
			hard: number;
			good: number;
			easy: number;
			reviewCards: number;
		}>(
			`
			SELECT
				substr(r.reviewed_at, 1, 10) as date,
				COUNT(*) as reviewsCompleted,
				SUM(CASE WHEN r.state = 0 THEN 1 ELSE 0 END) as newCardsStudied,
				COALESCE(SUM(r.time_spent_ms), 0) as totalTimeMs,
				SUM(CASE WHEN r.rating = 1 THEN 1 ELSE 0 END) as again,
				SUM(CASE WHEN r.rating = 2 THEN 1 ELSE 0 END) as hard,
				SUM(CASE WHEN r.rating = 3 THEN 1 ELSE 0 END) as good,
				SUM(CASE WHEN r.rating = 4 THEN 1 ELSE 0 END) as easy,
				SUM(CASE WHEN r.state = 2 THEN 1 ELSE 0 END) as reviewCards
			FROM review_log r
			JOIN cards c ON r.card_id = c.id
			WHERE r.deleted_at IS NULL AND c.deleted_at IS NULL
				AND ${notPreviewSql("r")}
				${excludeClause}
				${presetClause}
				AND r.reviewed_at >= ?
				AND r.reviewed_at < ?
			GROUP BY substr(r.reviewed_at, 1, 10)
			ORDER BY date
		`,
			params,
		);

		return rows.map(
			(row: {
				date: string;
				reviewsCompleted: number;
				newCardsStudied: number;
				totalTimeMs: number;
				again: number;
				hard: number;
				good: number;
				easy: number;
				reviewCards: number;
			}) => ({
				date: row.date,
				reviewsCompleted: row.reviewsCompleted,
				newCardsStudied: row.newCardsStudied,
				totalTimeMs: row.totalTimeMs,
				again: row.again,
				hard: row.hard,
				good: row.good,
				easy: row.easy,
				newCards: 0,
				learningCards: 0,
				reviewCards: row.reviewCards,
				reviewedCardIds: [],
			}),
		);
	}

	/**
	 * Answers per study day, oldest first. The log keeps UTC times, so rows are
	 * summed by minute and each minute goes to its local study day. Longer slots
	 * would cross the day start in time zones such as Nepal (+05:45).
	 */
	getDailyAnswers(
		dayStartHour: number,
		opts: { presetNames?: string[]; excludeSourceUids?: string[] } = {},
	): DailyAnswers[] {
		const { presetNames = [], excludeSourceUids = [] } = opts;
		const presetClause =
			presetNames.length > 0
				? `AND COALESCE(r.preset_name, 'Default') IN (${sqlPlaceholders(presetNames.length)})`
				: "";
		const excludeClause =
			excludeSourceUids.length > 0
				? `AND (c.source_uid IS NULL OR c.source_uid NOT IN (${sqlPlaceholders(excludeSourceUids.length)}))`
				: "";

		const minutes = this.db.query<DailyAnswers>(
			`
			SELECT
				substr(r.reviewed_at, 1, 16) as date,
				COUNT(*) as reviewsCompleted,
				SUM(r.rating = 1) as again,
				SUM(r.rating = 2) as hard,
				SUM(r.rating = 3) as good,
				SUM(r.rating = 4) as easy,
				SUM(r.state = 0) as fromNew,
				SUM(r.state IN (1, 3)) as fromLearning,
				SUM(r.state = 2) as fromReview,
				SUM(r.state = 2 AND r.rating > 1) as recalled,
				COALESCE(SUM(r.time_spent_ms), 0) as timeMs
			FROM review_log r
			JOIN cards c ON r.card_id = c.id
			WHERE r.deleted_at IS NULL AND c.deleted_at IS NULL
				AND ${notPreviewSql("r")}
				${presetClause}
				${excludeClause}
			GROUP BY substr(r.reviewed_at, 1, 16)
			ORDER BY 1
		`,
			[...presetNames, ...excludeSourceUids],
		);

		const days = new Map<string, DailyAnswers>();
		for (const minute of minutes) {
			const date = formatLocalDate(
				getTodayBoundary(dayStartHour, new Date(`${minute.date}:00.000Z`)),
			);
			const day = days.get(date);
			if (!day) {
				days.set(date, { ...minute, date });
				continue;
			}
			day.reviewsCompleted += minute.reviewsCompleted;
			day.again += minute.again;
			day.hard += minute.hard;
			day.good += minute.good;
			day.easy += minute.easy;
			day.fromNew += minute.fromNew;
			day.fromLearning += minute.fromLearning;
			day.fromReview += minute.fromReview;
			day.recalled += minute.recalled;
			day.timeMs += minute.timeMs;
		}
		return [...days.values()];
	}
}
