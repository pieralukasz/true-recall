/**
 * FSRS Statistics Types
 * Statistics panel and tracking
 */

/**
 * Daily statistics
 */
export interface DailyStats {
	/** New cards reviewed today */
	newReviewed: number;
	/** Reviews completed today */
	reviewsCompleted: number;
	/** Cards due today */
	dueToday: number;
	/** New cards remaining today */
	newRemaining: number;
	/** Date (YYYY-MM-DD) */
	date: string;
}

/**
 * Persistent daily statistics stored in .true-recall/stats.json
 */
export interface PersistentDailyStats {
	/** Date in YYYY-MM-DD format */
	date: string;
	/** IDs of cards reviewed today (for exclusion from queue) */
	reviewedCardIds: string[];
	/** Count of new cards studied today (for daily limit) */
	newCardsStudied: number;
	/** Total reviews completed today */
	reviewsCompleted: number;
	/** Total time spent reviewing in ms */
	totalTimeMs: number;
}

/**
 * Persistent stats file structure
 */
export interface PersistentStatsData {
	/** Schema version for migrations */
	version: number;
	/** Last update timestamp (ISO string) */
	lastUpdated: string;
	/** Daily stats keyed by date (YYYY-MM-DD) */
	daily: Record<string, PersistentDailyStats>;
}

/**
 * Extended daily stats with rating breakdown for statistics panel
 */
export interface ExtendedDailyStats extends PersistentDailyStats {
	/** Again rating count */
	again: number;
	/** Hard rating count */
	hard: number;
	/** Good rating count */
	good: number;
	/** Easy rating count */
	easy: number;
	/** New cards reviewed (state was New) */
	newCards: number;
	/** Learning/relearning cards reviewed */
	learningCards: number;
	/** Review cards studied */
	reviewCards: number;
}

/** Answers of one study day, counted from the review log. */
export interface DailyAnswers {
	/** Local study day, YYYY-MM-DD */
	date: string;
	reviewsCompleted: number;
	again: number;
	hard: number;
	good: number;
	easy: number;
	/** Reviews by the state the card was in before the answer. */
	fromNew: number;
	fromLearning: number;
	fromReview: number;
	/** Answers other than Again on cards in the Review state. */
	recalled: number;
	timeMs: number;
}

/**
 * Card maturity breakdown for pie chart
 * Young: Review cards with interval < 21 days
 * Mature: Review cards with interval >= 21 days
 */
export interface CardMaturityBreakdown {
	new: number;
	learning: number;
	young: number;
	mature: number;
	suspended: number;
	buried: number;
}

/**
 * Single bucket in collection health histogram
 */
export interface HealthBucket {
	/** Human-readable label */
	label: string;
	/** Number of cards in this bucket */
	count: number;
	/** Bucket color CSS variable (e.g. "--color-red") */
	colorVar: string;
}

/**
 * Snapshot of predicted retention across the full card collection
 */
export interface CollectionHealthSnapshot {
	/** Average predicted retention across all active cards (0-100%) */
	averageRetention: number;
	/** Distribution of cards by retention bucket */
	distribution: HealthBucket[];
	/** Number of active cards included in the snapshot */
	cardCount: number;
}

/**
 * Per-source-note performance row from SQL analytics
 */
export interface NotePerformanceRow {
	sourceUid: string;
	cardCount: number;
	avgLapses: number;
	avgDifficulty: number;
	reviewCount: number;
	/** null if no reviews yet */
	retentionRate: number | null;
	/** ISO timestamp or null */
	lastReviewed: string | null;
}

/**
 * Per-creation-source performance stats for AI vs manual comparison chart
 */
export interface CreationSourceStats {
	/** Source value: 'manual', 'ai', or 'anki_import' */
	source: string;
	/** Total number of cards with this source */
	cardCount: number;
	/** Average number of lapses per card */
	avgLapses: number;
	/** Retention rate (% of reviews rated Good or Easy), null if no reviews */
	retentionRate: number | null;
}

/**
 * Today summary for statistics panel
 */
export interface TodaySummary {
	/** Total cards studied */
	studied: number;
	/** Time spent in minutes */
	minutes: number;
	/** New cards studied */
	newCards: number;
	/** Review cards studied */
	reviewCards: number;
	/** Again count */
	again: number;
	/** Correct rate (good+easy / total) */
	correctRate: number;
}

/**
 * Streak information
 */
export interface StreakInfo {
	/** Current streak in days */
	current: number;
	/** Longest streak in days */
	longest: number;
}
