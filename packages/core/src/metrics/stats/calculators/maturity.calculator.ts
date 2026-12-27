/**
 * Maturity Calculator
 * Calculates card maturity breakdown statistics
 */

import { State } from "ts-fsrs";

import { isLearningState } from "../../../helpers/card-state";
import type { SqliteStoreService } from "../../../persistence/sqlite/SqliteStoreService";
import type { CardMaturityBreakdown, CardSchedulingMeta } from "../../../types";

/**
 * Calculator for card maturity statistics
 */
export class MaturityCalculator {
	constructor(private sqliteStore: SqliteStoreService | null = null) {}

	/**
	 * Set SQLite store for optimized queries
	 */
	setSqliteStore(store: SqliteStoreService): void {
		this.sqliteStore = store;
	}

	/**
	 * Get card maturity breakdown for pie chart
	 * Young: Review cards with interval < 21 days
	 * Mature: Review cards with interval >= 21 days
	 */
	calculate(allCards: CardSchedulingMeta[]): CardMaturityBreakdown {
		if (this.sqliteStore) {
			return this.sqliteStore.stats.getCardMaturityBreakdown();
		}

		// Fallback to iterating all cards
		return this.calculateFromCards(allCards);
	}

	/**
	 * Calculate breakdown from card array
	 */
	calculateFromCards(allCards: CardSchedulingMeta[]): CardMaturityBreakdown {
		const now = new Date();

		// Single-pass accumulator (O(n) instead of O(n*6))
		const counts: CardMaturityBreakdown = {
			new: 0,
			learning: 0,
			young: 0,
			mature: 0,
			suspended: 0,
			buried: 0,
		};

		for (const c of allCards) {
			// Suspended takes precedence
			if (c.fsrs.suspended) {
				counts.suspended++;
				continue;
			}

			if (c.fsrs.buriedUntil && new Date(c.fsrs.buriedUntil) > now) {
				counts.buried++;
				continue;
			}

			// Active cards - categorize by state
			if (c.fsrs.state === State.New) {
				counts.new++;
			} else if (isLearningState(c.fsrs.state)) {
				counts.learning++;
			} else if (c.fsrs.state === State.Review) {
				if (c.fsrs.scheduledDays < 21) {
					counts.young++;
				} else {
					counts.mature++;
				}
			}
		}

		return counts;
	}
}
