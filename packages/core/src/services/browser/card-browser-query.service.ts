import type { SqliteStoreService } from "@true-recall/core/persistence/sqlite";
import { sqlPlaceholders } from "@true-recall/core/persistence/sqlite/sql-utils";
import {
	buildBrowserQuery,
	type SqlQuery,
} from "@true-recall/core/services/browser/browser-query-builder";
import type { FrontmatterIndexService } from "@true-recall/core/services/notes/frontmatter-index.service";
import type { HierarchyService } from "@true-recall/core/services/notes/hierarchy.service";
import type { FSRSCardData } from "@true-recall/core/types";
import type {
	BrowserCard,
	BrowserResult,
	FilterState,
	SortConfig,
} from "@true-recall/core/types/browser.types";
import { fileBasename } from "@true-recall/core/utils";

export class CardBrowserQueryService {
	constructor(
		private cardStore: SqliteStoreService,
		private frontmatterIndex: FrontmatterIndexService,
		private hierarchyService?: HierarchyService,
	) {}

	query(
		filter: FilterState,
		sort: SortConfig,
		limit: number,
		offset: number,
	): BrowserResult {
		const sqlQuery = this.buildFilteredQuery(filter, sort, limit, offset);

		const rawCards = this.cardStore.cards.browserQuery(
			sqlQuery.where,
			sqlQuery.params,
			sqlQuery.orderBy,
			sqlQuery.limit,
			sqlQuery.offset,
		);

		const totalCount = this.cardStore.cards.browserCount(
			sqlQuery.where,
			sqlQuery.params,
		);

		const cards = rawCards.map((card) => this.toBrowserCard(card));
		return { cards, totalCount };
	}

	/** A single row as the table renders it; null once the card is gone. */
	getBrowserCard(cardId: string): BrowserCard | null {
		const card = this.cardStore.get(cardId);
		return card ? this.toBrowserCard(card) : null;
	}

	getMatchingCardIds(filter: FilterState): string[] {
		const sqlQuery = this.buildFilteredQuery(
			filter,
			{ column: "due", direction: "asc" },
			1,
			0,
		);
		return this.cardStore.cards.browserQueryIds(
			sqlQuery.where,
			sqlQuery.params,
		);
	}

	/** Get sidebar facet counts (states, types, sources, etc.) */
	getFacetCounts(showArchived = false): {
		states: Record<string, number>;
		cardTypes: Record<string, number>;
		createdVia: Record<string, number>;
		sourceNotes: { uid: string; name: string; count: number }[];
		flags: Record<string, number>;
		/** Note tags with card counts, sorted by name. */
		tags: { name: string; count: number }[];
	} {
		const allCards = this.cardStore.cards.getAll();
		const archivedUids = this.getArchivedSourceUids(showArchived);
		const states: Record<string, number> = {};
		const cardTypes: Record<string, number> = {};
		const createdVia: Record<string, number> = {};
		const sourceMap = new Map<string, number>();
		const flags: Record<string, number> = {};
		const tagMap = new Map<string, number>();

		const now = new Date();
		for (const card of allCards) {
			if (archivedUids.has(card.sourceUid ?? "")) continue;

			// State counts (including virtual states)
			if (card.suspended) {
				states.suspended = (states.suspended ?? 0) + 1;
			} else if (card.buriedUntil && new Date(card.buriedUntil) > now) {
				states.buried = (states.buried ?? 0) + 1;
			} else {
				const stateKey = ["new", "learning", "review", "relearning"][
					card.state
				];
				if (stateKey) states[stateKey] = (states[stateKey] ?? 0) + 1;
			}

			// Card type counts
			const ct = card.cardType ?? "basic";
			cardTypes[ct] = (cardTypes[ct] ?? 0) + 1;

			// Created via counts
			const cv = card.createdVia ?? "manual";
			createdVia[cv] = (createdVia[cv] ?? 0) + 1;

			// Flag counts (0 = no flag is not a facet)
			const fl = card.flag ?? 0;
			if (fl !== 0) flags[fl] = (flags[fl] ?? 0) + 1;

			for (const tag of card.tags ?? []) {
				tagMap.set(tag, (tagMap.get(tag) ?? 0) + 1);
			}

			// Source note counts
			if (card.sourceUid) {
				sourceMap.set(card.sourceUid, (sourceMap.get(card.sourceUid) ?? 0) + 1);
			}
		}

		// Cards of deleted notes have no name to pick; they are found as orphaned.
		const sourceNotes = Array.from(sourceMap.entries())
			.flatMap(([uid, count]) => {
				const filePath = this.frontmatterIndex.getFileByValue(
					"flashcard_uid",
					uid,
				);
				return filePath ? [{ uid, name: fileBasename(filePath), count }] : [];
			})
			.sort((a, b) => a.name.localeCompare(b.name));

		const tags = Array.from(tagMap, ([name, count]) => ({ name, count })).sort(
			(a, b) => a.name.localeCompare(b.name),
		);

		return { states, cardTypes, createdVia, sourceNotes, flags, tags };
	}

	/** Card IDs with no linked source note (null sourceUid or unresolved) */
	getOrphanedCardIds(): string[] {
		const allCards = this.cardStore.cards.getAll();
		const orphanedIds: string[] = [];

		for (const card of allCards) {
			if (!card.sourceUid) {
				orphanedIds.push(card.id);
				continue;
			}
			const file = this.frontmatterIndex.getFileByValue(
				"flashcard_uid",
				card.sourceUid,
			);
			if (!file) orphanedIds.push(card.id);
		}

		return orphanedIds;
	}

	/** Unique source UIDs that no longer resolve to a vault note */
	private getOrphanedSourceUids(): string[] {
		const allCards = this.cardStore.cards.getAll();
		const orphanedUids = new Set<string>();

		for (const card of allCards) {
			if (!card.sourceUid) continue;
			if (orphanedUids.has(card.sourceUid)) continue;
			const file = this.frontmatterIndex.getFileByValue(
				"flashcard_uid",
				card.sourceUid,
			);
			if (!file) orphanedUids.add(card.sourceUid);
		}

		return [...orphanedUids];
	}

	private getArchivedSourceUids(showArchived: boolean): Set<string> {
		if (showArchived || !this.hierarchyService) return new Set<string>();
		return this.hierarchyService.getArchivedSourceUids();
	}

	private applyArchivedFilter(
		where: string,
		params: (string | number)[],
		archivedUids: Set<string>,
	): { where: string; params: (string | number)[] } {
		if (archivedUids.size === 0) {
			return { where, params };
		}

		const ids = [...archivedUids];
		return {
			where: `(${where}) AND (c.source_uid IS NULL OR c.source_uid NOT IN (${sqlPlaceholders(ids.length)}))`,
			params: [...params, ...ids],
		};
	}

	private buildFilteredQuery(
		filter: FilterState,
		sort: SortConfig,
		limit: number,
		offset: number,
	): SqlQuery {
		const resolvedFilter = this.resolveNoteFilters(filter);
		const fts5Available = this.cardStore.notes.isFts5Available();
		const sqlQuery = buildBrowserQuery(resolvedFilter, sort, limit, offset, {
			fts5Available,
		});

		if (resolvedFilter.orphanedOnly) {
			const orphanedUids = this.getOrphanedSourceUids();
			const conditions: string[] = ["c.source_uid IS NULL"];
			if (orphanedUids.length > 0) {
				conditions.push(
					`c.source_uid IN (${sqlPlaceholders(orphanedUids.length)})`,
				);
				sqlQuery.params.push(...orphanedUids);
			}
			sqlQuery.where += ` AND (${conditions.join(" OR ")})`;
		}

		const archivedUids = this.getArchivedSourceUids(
			!!resolvedFilter.showArchived,
		);
		const filtered = this.applyArchivedFilter(
			sqlQuery.where,
			sqlQuery.params,
			archivedUids,
		);

		return {
			...sqlQuery,
			where: filtered.where,
			params: filtered.params,
		};
	}

	private resolveNoteFilters(filter: FilterState): FilterState {
		if (filter.sourceUids.length === 0) return filter;

		// sourceUids may contain note names (from "note:Biology")
		// Build a basename→uid lookup from all known flashcard_uid values
		const allUids = this.frontmatterIndex.getAllValues("flashcard_uid");
		const basenameToUid = new Map<string, string>();
		for (const uid of allUids) {
			const filePath = this.frontmatterIndex.getFileByValue(
				"flashcard_uid",
				uid,
			);
			if (filePath) {
				basenameToUid.set(fileBasename(filePath).toLowerCase(), uid);
			}
		}

		const resolvedUids: string[] = [];
		for (const nameOrUid of filter.sourceUids) {
			const matchedUid = basenameToUid.get(nameOrUid.toLowerCase());
			if (matchedUid) {
				resolvedUids.push(matchedUid);
			} else {
				// Not a note name — assume it's already a UID
				resolvedUids.push(nameOrUid);
			}
		}

		return { ...filter, sourceUids: resolvedUids };
	}

	private toBrowserCard(card: FSRSCardData): BrowserCard {
		const file = card.sourceUid
			? this.frontmatterIndex.getFileByValue("flashcard_uid", card.sourceUid)
			: null;

		let presetName: string | null = null;
		if (file) {
			const vals = this.frontmatterIndex.getValues("fsrs_preset", file);
			if (vals.length > 0 && vals[0]) presetName = vals[0];
		}

		let projects: string[] = [];
		if (file) {
			const vals = this.frontmatterIndex.getValues("parents", file);
			projects = vals.filter(Boolean);
		}

		return {
			id: card.id,
			question: card.question ?? "",
			answer: card.answer ?? "",
			state: card.state,
			due: card.due,
			stability: card.stability,
			difficulty: card.difficulty,
			reps: card.reps,
			lapses: card.lapses,
			scheduledDays: card.scheduledDays,
			lastReview: card.lastReview,
			createdAt: card.createdAt ?? null,
			suspended: card.suspended ?? false,
			buriedUntil: card.buriedUntil ?? null,
			flag: card.flag ?? 0,
			sourceUid: card.sourceUid ?? null,
			sourceNoteName: file?.split("/").pop()?.replace(/\.md$/, "") ?? null,
			sourceNotePath: file ?? null,
			cardType: card.cardType ?? "basic",
			createdVia: card.createdVia ?? null,
			editCount: card.editCount ?? 0,
			aiEditCount: card.aiEditCount ?? 0,
			contentEditedAt: card.contentEditedAt ?? null,
			presetName,
			projects,
			ioImagePath: card.ioImagePath,
			ioRegionsJson: card.ioRegionsJson,
			clozeTemplate: card.clozeTemplate,
			clozeIndex: card.clozeIndex,
			templateOrd: card.templateOrd,
			noteTypeId: card.noteTypeId,
		};
	}
}
