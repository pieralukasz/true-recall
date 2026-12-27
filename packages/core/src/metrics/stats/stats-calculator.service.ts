import { State } from "ts-fsrs";

import type { FlashcardManager } from "../../flashcard/flashcard.service";
import type { SqliteStoreService } from "../../persistence/sqlite/SqliteStoreService";
import type { FSRSService } from "../../services/fsrs/fsrs.service";
import type {
	CardMaturityBreakdown,
	CardSchedulingMeta,
	CollectionHealthSnapshot,
	ExtendedDailyStats,
	HealthBucket,
	NotePerformanceRow,
	TodaySummary,
} from "../../types";
import { formatLocalDate, getTodayBoundary } from "../../utils";
import {
	MaturityCalculator,
	StreakCalculator,
	type StreakInfo,
} from "./calculators";
import { EMPTY_FILTER, type StatsFilterContext } from "./stats-filter.types";

/**
 * Platform-agnostic session persistence interface for stats.
 */
export interface ISessionPersistenceForStats {
	getAllDailyStatsSummary(): Record<string, ExtendedDailyStats>;
	getTodayStats(): ExtendedDailyStats;
}

export class StatsCalculatorService {
	private sessionPersistence: ISessionPersistenceForStats;
	private fsrsService: FSRSService;
	private sqliteStore: SqliteStoreService | null = null;
	private dayStartHour = 4;
	private filter: StatsFilterContext = EMPTY_FILTER;
	private filterCacheKey = this.buildFilterCacheKey(EMPTY_FILTER);
	private cardSnapshot: CardSchedulingMeta[] | null = null;
	private filteredCardsCache: {
		filterKey: string;
		source: CardSchedulingMeta[];
		result: CardSchedulingMeta[];
	} | null = null;
	private dailyStatsCache = new Map<
		string,
		Record<string, ExtendedDailyStats>
	>();
	private healthCache: {
		filterKey: string;
		source: CardSchedulingMeta[];
		minuteBucket: number;
		result: CollectionHealthSnapshot;
	} | null = null;

	// Specialized calculators
	private streakCalculator = new StreakCalculator();
	private maturityCalculator = new MaturityCalculator();

	constructor(
		fsrsService: FSRSService,
		private flashcardManager: FlashcardManager,
		sessionPersistence: ISessionPersistenceForStats,
		dayStartHour?: number,
	) {
		this.sessionPersistence = sessionPersistence;
		this.fsrsService = fsrsService;
		if (dayStartHour !== undefined) this.dayStartHour = dayStartHour;
	}

	setSqliteStore(store: SqliteStoreService): void {
		this.sqliteStore = store;
		this.maturityCalculator.setSqliteStore(store);
	}

	setDayStartHour(hour: number): void {
		this.dayStartHour = hour;
	}

	setFilter(ctx: StatsFilterContext): void {
		this.filter = ctx;
		const nextKey = this.buildFilterCacheKey(ctx);
		if (nextKey === this.filterCacheKey) return;
		this.filterCacheKey = nextKey;
		this.filteredCardsCache = null;
		this.clearDailyStatsCaches();
	}

	setCardSnapshot(cards: CardSchedulingMeta[]): void {
		if (this.cardSnapshot === cards) return;
		this.cardSnapshot = cards;
		this.filteredCardsCache = null;
		this.clearDailyStatsCaches();
	}

	private get isFilterActive(): boolean {
		return (
			this.filter.archivedSourceUids.size > 0 ||
			this.filter.presetNames !== null
		);
	}

	private getFilteredCards(): CardSchedulingMeta[] {
		const sourceCards =
			this.cardSnapshot ?? this.flashcardManager.getAllFSRSCards();
		const cached = this.filteredCardsCache;
		if (
			cached &&
			cached.filterKey === this.filterCacheKey &&
			cached.source === sourceCards
		) {
			return cached.result;
		}

		if (!this.isFilterActive) {
			this.filteredCardsCache = {
				filterKey: this.filterCacheKey,
				source: sourceCards,
				result: sourceCards,
			};
			return sourceCards;
		}

		let cards = sourceCards;

		if (this.filter.archivedSourceUids.size > 0) {
			cards = cards.filter(
				(c) => !c.sourceUid || !this.filter.archivedSourceUids.has(c.sourceUid),
			);
		}

		if (this.filter.presetSourceUids) {
			cards = cards.filter(
				(c) =>
					c.sourceUid !== undefined &&
					this.filter.presetSourceUids?.has(c.sourceUid),
			);
		}

		this.filteredCardsCache = {
			filterKey: this.filterCacheKey,
			source: sourceCards,
			result: cards,
		};

		return cards;
	}

	private getFilteredDailyStats(): Record<string, ExtendedDailyStats> {
		const todayKey = formatLocalDate(getTodayBoundary(this.dayStartHour));
		const cacheKey = `all:${todayKey}:${this.filterCacheKey}`;
		const cached = this.dailyStatsCache.get(cacheKey);
		if (cached) return cached;

		if (this.dailyStatsCache.size >= 20) {
			for (const oldest of this.dailyStatsCache.keys()) {
				this.dailyStatsCache.delete(oldest);
				break;
			}
		}

		let result: Record<string, ExtendedDailyStats>;
		if (!this.isFilterActive) {
			result = this.sessionPersistence.getAllDailyStatsSummary();
		} else if (!this.sqliteStore) {
			result = {};
		} else {
			const rows = this.sqliteStore.stats.getDailyStatsFromReviewLog(
				"1970-01-01",
				todayKey,
				{
					presetNames: this.filter.presetNames
						? [...this.filter.presetNames]
						: undefined,
					excludeSourceUids: [...this.filter.archivedSourceUids],
				},
			);

			result = {};
			for (const row of rows) {
				result[row.date] = row;
			}
		}

		this.dailyStatsCache.set(cacheKey, result);
		return result;
	}

	getAllDailyStats(): Record<string, ExtendedDailyStats> {
		return this.getFilteredDailyStats();
	}

	getCardMaturityBreakdown(): CardMaturityBreakdown {
		const cards = this.getFilteredCards();
		// The SQL fast path counts the whole collection; with a filter active
		// the (already filtered) card list must be aggregated in memory.
		return this.isFilterActive
			? this.maturityCalculator.calculateFromCards(cards)
			: this.maturityCalculator.calculate(cards);
	}

	getTodaySummary(): TodaySummary {
		if (this.isFilterActive) {
			const today = formatLocalDate(getTodayBoundary(this.dayStartHour));
			const todayStats = this.getFilteredDailyStats()[today];
			if (!todayStats) return emptyTodaySummary();

			const totalRatings =
				(todayStats.again ?? 0) +
				(todayStats.hard ?? 0) +
				(todayStats.good ?? 0) +
				(todayStats.easy ?? 0);
			const correctReviews = (todayStats.good ?? 0) + (todayStats.easy ?? 0);

			return {
				studied: todayStats.reviewsCompleted,
				minutes: Math.round(todayStats.totalTimeMs / 60000),
				newCards: todayStats.newCardsStudied,
				reviewCards: todayStats.reviewCards ?? 0,
				again: todayStats.again ?? 0,
				correctRate: totalRatings > 0 ? correctReviews / totalRatings : 0,
			};
		}

		const todayStats = this.sessionPersistence.getTodayStats();

		const totalRatings =
			(todayStats.again ?? 0) +
			(todayStats.hard ?? 0) +
			(todayStats.good ?? 0) +
			(todayStats.easy ?? 0);
		const correctReviews = (todayStats.good ?? 0) + (todayStats.easy ?? 0);

		return {
			studied: todayStats.reviewsCompleted,
			minutes: Math.round(todayStats.totalTimeMs / 60000),
			newCards: todayStats.newCardsStudied,
			reviewCards: todayStats.reviewCards ?? 0,
			again: todayStats.again ?? 0,
			correctRate: totalRatings > 0 ? correctReviews / totalRatings : 0,
		};
	}

	getStreakInfo(): StreakInfo {
		const allStats = this.getFilteredDailyStats();
		return this.streakCalculator.calculate(allStats, this.dayStartHour);
	}

	getCollectionHealthSnapshot(): CollectionHealthSnapshot {
		const filteredCards = this.getFilteredCards();
		const minuteBucket = Math.floor(Date.now() / 60000);

		if (
			this.healthCache &&
			this.healthCache.filterKey === this.filterCacheKey &&
			this.healthCache.source === filteredCards &&
			this.healthCache.minuteBucket === minuteBucket
		) {
			return this.healthCache.result;
		}

		const allCards = filteredCards.filter(
			(c) => c.fsrs.state !== State.New && !c.fsrs.suspended,
		);

		if (allCards.length === 0) {
			const result: CollectionHealthSnapshot = {
				averageRetention: 0,
				distribution: buildHealthBuckets([]),
				cardCount: 0,
			};
			this.healthCache = {
				filterKey: this.filterCacheKey,
				source: filteredCards,
				minuteBucket,
				result,
			};
			return result;
		}

		const now = new Date();
		const retrievabilities = allCards.map((c) =>
			this.fsrsService.getRetrievability(c.fsrs, now),
		);

		const avg =
			retrievabilities.reduce((s, r) => s + r, 0) / retrievabilities.length;

		const result: CollectionHealthSnapshot = {
			averageRetention: Math.round(avg * 100),
			distribution: buildHealthBuckets(retrievabilities),
			cardCount: allCards.length,
		};
		this.healthCache = {
			filterKey: this.filterCacheKey,
			source: filteredCards,
			minuteBucket,
			result,
		};
		return result;
	}

	getNotePerformance(): NotePerformanceRow[] {
		if (this.sqliteStore) {
			if (this.isFilterActive) {
				return this.sqliteStore.stats.getNotePerformanceFiltered(
					[...this.filter.archivedSourceUids],
					this.filter.presetSourceUids
						? [...this.filter.presetSourceUids]
						: undefined,
				);
			}
			return this.sqliteStore.stats.getNotePerformance();
		}
		return [];
	}

	private clearDailyStatsCaches(): void {
		this.dailyStatsCache.clear();
		this.healthCache = null;
	}

	private buildFilterCacheKey(ctx: StatsFilterContext): string {
		const archived = [...ctx.archivedSourceUids].sort().join("|");
		const presetNames = ctx.presetNames
			? [...ctx.presetNames].sort().join("|")
			: "";
		const presetSourceUids = ctx.presetSourceUids
			? [...ctx.presetSourceUids].sort().join("|")
			: "";

		return `a:${archived};pn:${presetNames};ps:${presetSourceUids}`;
	}
}

const HEALTH_BUCKETS: { label: string; threshold: number; colorVar: string }[] =
	[
		{ label: "At risk (<50%)", threshold: 0.5, colorVar: "--color-red" },
		{ label: "Low (50-70%)", threshold: 0.7, colorVar: "--color-orange" },
		{ label: "Medium (70-85%)", threshold: 0.85, colorVar: "--color-yellow" },
		{ label: "High (85-95%)", threshold: 0.95, colorVar: "--color-green" },
		{ label: "Strong (>95%)", threshold: 1, colorVar: "--color-cyan" },
	];

function buildHealthBuckets(retrievabilities: number[]): HealthBucket[] {
	const counts = new Map<number, number>(HEALTH_BUCKETS.map((_, i) => [i, 0]));
	for (const r of retrievabilities) {
		const idx = HEALTH_BUCKETS.findIndex((b) => r < b.threshold);
		const bucketIdx = idx === -1 ? HEALTH_BUCKETS.length - 1 : idx;
		counts.set(bucketIdx, (counts.get(bucketIdx) ?? 0) + 1);
	}
	return HEALTH_BUCKETS.map((b, i) => ({
		label: b.label,
		count: counts.get(i) ?? 0,
		colorVar: b.colorVar,
	}));
}

function emptyTodaySummary(): TodaySummary {
	return {
		studied: 0,
		minutes: 0,
		newCards: 0,
		reviewCards: 0,
		again: 0,
		correctRate: 0,
	};
}
