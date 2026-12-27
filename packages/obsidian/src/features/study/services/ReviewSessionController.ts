import { State } from "ts-fsrs";

import {
	type INoteResolver,
	preparePreviewAnswer,
	ReviewSessionEngine,
} from "@true-recall/core/services";
import { maxIntervalDays } from "@true-recall/core/services/fsrs/fsrs.service";
import { ReviewService } from "@true-recall/core/services/review/review.service";
import type {
	CardSchedulingMeta,
	FSRSFlashcardItem,
	FSRSPreset,
	Grade,
	ReviewResult,
} from "@true-recall/core/types";
import { previewRatingFromGrade } from "@true-recall/core/types";
import type {
	ReviewSessionTopUp,
	ReviewSessionTopUpAvailability,
	SessionFilters,
} from "@true-recall/core/types/review-session.types";
import { isPreviewCustomStudy } from "@true-recall/core/types/review-session.types";

import { ObsidianNoteResolver } from "@true-recall/obsidian/adapters/ObsidianNoteResolver";
import type { CommandService } from "@true-recall/obsidian/commands";
import { ReviewAnswerCommand } from "@true-recall/obsidian/commands/commands/review-answer.cmd";
import { G } from "@true-recall/obsidian/data";
import { Q } from "@true-recall/obsidian/data/queries";
import type { ReviewApi } from "@true-recall/obsidian/store";

import type TrueRecallPlugin from "../../../main";

export interface BuiltReviewSession {
	queue: FSRSFlashcardItem[];
	resolvedProjectUids: Set<string> | null;
}

export interface ReviewGradeOutcome {
	card: FSRSFlashcardItem;
	updatedCard: FSRSFlashcardItem;
	result: ReviewResult;
	hasMore: boolean;
	nextCard: FSRSFlashcardItem | null;
	preset: FSRSPreset;
	leechSuspended: boolean;
	/** This answer added the leech tag to the card's note. */
	leechTagged: boolean;
	buriedSiblings: FSRSFlashcardItem[];
}

export class ReviewSessionController {
	private readonly engine = new ReviewSessionEngine();
	private readonly reviewService = new ReviewService();
	private readonly noteResolver: INoteResolver;

	constructor(
		private readonly plugin: TrueRecallPlugin,
		private readonly getReview: () => ReviewApi,
		private readonly commandService: CommandService | null = plugin.commandService,
	) {
		this.noteResolver = new ObsidianNoteResolver(plugin.app);
	}

	private getAllCards(): CardSchedulingMeta[] {
		const allMetaMap =
			this.plugin.dataLayer?.get<Map<string, CardSchedulingMeta>>(Q.ALL_META) ??
			new Map<string, CardSchedulingMeta>();
		return [...allMetaMap.values()];
	}

	buildSession(filters: SessionFilters): BuiltReviewSession {
		const snapshot = this.engine.bootstrap(
			{
				allCards: this.getAllCards(),
				archivedSourceUids:
					this.plugin.hierarchyService.getArchivedSourceUids(),
				settings: this.plugin.settings,
				sessionPersistence: this.plugin.sessionPersistence,
				presetService: this.plugin.presetService,
				noteResolver: this.noteResolver,
				hierarchyService: this.plugin.hierarchyService,
				fsrsService: this.plugin.fsrsService,
				reviewService: this.reviewService,
			},
			filters,
		);

		const queueIds = snapshot.queue.map((card) => card.id);
		const queue = this.plugin.flashcardManager.getCardsByIds(queueIds);
		const resolvedProjectUids = filters.projectPath
			? this.plugin.hierarchyService.getSourceUidsForProject(
					filters.projectPath,
				)
			: null;

		return {
			queue,
			resolvedProjectUids,
		};
	}

	buildTopUpSession(
		filters: SessionFilters,
		topUp: ReviewSessionTopUp,
	): BuiltReviewSession {
		return this.buildSession({ ...filters, topUp });
	}

	getTopUpAvailability(
		filters: SessionFilters,
	): ReviewSessionTopUpAvailability {
		const count = Number.MAX_SAFE_INTEGER;
		return {
			review: this.buildTopUpSession(filters, {
				kind: "review",
				count,
			}).queue.length,
			new: this.buildTopUpSession(filters, { kind: "new", count }).queue.length,
		};
	}

	rebuildActiveSession(
		filters: SessionFilters,
		currentCardId?: string | null,
	): void {
		const review = this.getReview();
		if (!review.isActiveSession()) return;

		const { queue } = this.buildSession(filters);
		review.replaceQueue(
			queue,
			currentCardId ?? review.getCurrentCard()?.id ?? null,
		);
	}

	resolvePreset(card: FSRSFlashcardItem, filters: SessionFilters): FSRSPreset {
		return this.plugin.presetService.resolvePresetForCard(card, {
			projectPath: filters.projectPath,
		});
	}

	gradeCurrentCard(
		rating: Grade,
		filters: SessionFilters,
	): ReviewGradeOutcome | null {
		const review = this.getReview();
		const card = review.getCurrentCard();
		if (!card) return null;

		const preset = this.resolvePreset(card, filters);
		const presetSettings = this.plugin.presetService.toFSRSSettings(preset);
		const responseTime = Date.now() - review.questionShownTime;
		const currentIndex = review.currentIndex;
		const isNewCard = card.fsrs.state === State.New;
		const previousState = card.fsrs.state;

		if (isPreviewCustomStudy(filters)) {
			const { answeredCard, requeueData } = preparePreviewAnswer(
				card,
				rating,
				review.queue.length,
			);
			const hasMore = review.recordAnswerAndNext(
				rating,
				answeredCard,
				requeueData,
			);
			if (!requeueData) {
				this.plugin.removeCardsFromTemporaryDeck(filters.temporaryDeckId, [
					card.id,
				]);
			}
			this.plugin.sessionPersistence.recordPreviewReview(
				card.id,
				responseTime,
				rating,
				previousState,
				preset.name,
			);
			this.plugin.dataLayer?.invalidateGroups([G.STATS]);

			const result: ReviewResult = {
				cardId: card.id,
				rating,
				timestamp: Date.now(),
				responseTime,
				previousState,
				scheduledDays: 0,
				elapsedDays: card.fsrs.lastReview
					? Math.max(
							0,
							Math.floor(
								(Date.now() - new Date(card.fsrs.lastReview).getTime()) /
									(24 * 60 * 60 * 1000),
							),
						)
					: 0,
			};

			return {
				card,
				updatedCard: answeredCard,
				result,
				hasMore,
				nextCard: hasMore ? review.getCurrentCard() : null,
				preset,
				leechSuspended: false,
				leechTagged: false,
				buriedSiblings: [],
			};
		}

		const transition = this.engine.prepareAnswer(
			card,
			rating,
			this.plugin.fsrsService,
			review.queue,
			review.currentIndex + 1,
			{
				responseTime,
				presetSettings,
				reviewOrder: preset.reviewOrder ?? this.plugin.settings.reviewOrder,
				leechThreshold: preset.leechThreshold,
				leechAction: preset.leechAction,
				skipLeechSuspend: filters.crammingMode === true,
			},
			this.reviewService,
		);
		transition.updatedCard = {
			...transition.updatedCard,
			fsrs:
				this.plugin.fsrsHelper?.balanceScheduledReview(
					card.id,
					transition.updatedCard.fsrs,
					maxIntervalDays(card.fsrs.state, presetSettings),
					{
						rating: previewRatingFromGrade(rating),
						rawPreview: this.plugin.fsrsService.getSchedulingPreview(
							card.fsrs,
							presetSettings,
						),
					},
				) ?? transition.updatedCard.fsrs,
		};

		if (filters.crammingMode) {
			const hasMore = review.recordAnswerAndNext(
				rating,
				transition.updatedCard,
				transition.requeueData,
			);
			return {
				card,
				updatedCard: transition.updatedCard,
				result: transition.result,
				hasMore,
				nextCard: hasMore ? review.getCurrentCard() : null,
				preset,
				leechSuspended: transition.leechSuspended,
				leechTagged: false,
				buriedSiblings: [],
			};
		}

		const hasMore = review.recordAnswerAndNext(
			rating,
			transition.updatedCard,
			transition.requeueData,
		);
		const buriedSiblings =
			preset.burySiblings !== false ? this.burySiblingCards(card, review) : [];
		const returnedCardIds = buriedSiblings.map((sibling) => sibling.id);
		if (!transition.requeueData) {
			returnedCardIds.push(card.id);
		}

		// Burying removes siblings from the queue, which shifts the requeued
		// "Again" copy left of its captured position — undo would then splice
		// out an unrelated card. Resolve the copy's actual index by id.
		let requeuedAtIndex = transition.requeueData?.position;
		if (requeuedAtIndex !== undefined && buriedSiblings.length > 0) {
			const idx = this.getReview().queue.findIndex((c) => c.id === card.id);
			if (idx >= 0) requeuedAtIndex = idx;
		}

		const cmd = new ReviewAnswerCommand({
			card: { ...card },
			originalFsrs: { ...card.fsrs },
			updatedFsrs: transition.updatedCard.fsrs,
			previousIndex: currentIndex,
			wasNewCard: isNewCard,
			rating,
			previousState,
			scheduledDays: transition.result.scheduledDays,
			elapsedDays: transition.result.elapsedDays,
			responseTime,
			presetName: preset.name,
			requeuedAtIndex,
			buriedSiblings: buriedSiblings.length > 0 ? buriedSiblings : undefined,
			addLeechTag: transition.leechTagged,
			disperseSiblings: () =>
				this.plugin.fsrsHelper?.disperseSiblingsAfterReview(
					card,
					transition.updatedCard.fsrs,
				).changes ?? [],
			getReview: this.getReview,
			onPersisted:
				returnedCardIds.length > 0
					? () =>
							this.plugin.removeCardsFromTemporaryDeck(
								filters.temporaryDeckId,
								returnedCardIds,
							)
					: undefined,
		});

		void this.commandService?.execute(cmd);

		return {
			card,
			updatedCard: transition.updatedCard,
			result: transition.result,
			hasMore,
			nextCard: hasMore ? review.getCurrentCard() : null,
			preset,
			leechSuspended: transition.leechSuspended,
			leechTagged: transition.leechTagged,
			buriedSiblings,
		};
	}

	private burySiblingCards(
		card: FSRSFlashcardItem,
		review: ReviewApi,
	): FSRSFlashcardItem[] {
		if (card.cardType !== "image-occlusion" && card.cardType !== "cloze") {
			return [];
		}
		if (!card.noteId) return [];

		const siblings: FSRSFlashcardItem[] = [];
		for (let i = review.currentIndex; i < review.queue.length; i++) {
			const candidate = review.queue[i];
			if (
				candidate &&
				candidate.id !== card.id &&
				candidate.noteId === card.noteId
			) {
				siblings.push({ ...candidate });
			}
		}

		if (siblings.length > 0) {
			review.removeCardsByIds(siblings.map((sibling) => sibling.id));
		}

		return siblings;
	}
}
