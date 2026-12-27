import type { AssistantReviewAttemptContext } from "@true-recall/core/ai/assistant";
import type { SemanticGradingResult } from "@true-recall/core/types";

/** Snapshot of the current type-in attempt used to seed a follow-up question. */
export interface ReviewFollowUpAttempt {
	typedAnswer: string;
	semanticResult: SemanticGradingResult | null;
}

function toReviewAttemptContext(
	attempt: ReviewFollowUpAttempt,
): AssistantReviewAttemptContext {
	return {
		typedAnswer: attempt.typedAnswer.trim(),
		...(attempt.semanticResult
			? {
					verdict: attempt.semanticResult.verdict,
					teacherComment: attempt.semanticResult.teacherComment,
					covered: attempt.semanticResult.covered,
					missing: attempt.semanticResult.missing,
					errors: attempt.semanticResult.errors,
				}
			: {}),
	};
}

/**
 * "Cards from gaps" shows only when the grading names something the answer
 * missed or got wrong: those points are what the cards are made from.
 */
export function hasGradingGaps(
	result:
		| { missing?: readonly string[]; errors?: readonly string[] }
		| null
		| undefined,
): boolean {
	if (!result) return false;
	const nonEmpty = (points: readonly string[] | undefined) =>
		(points ?? []).some((p) => p.trim() !== "");
	return nonEmpty(result.missing) || nonEmpty(result.errors);
}

/**
 * The attempt to hand the AI with a question about the visible card: only
 * once the answer is revealed and something was typed, so a plain review
 * (or a card not yet answered) carries no attempt.
 */
export function revealedReviewAttempt(
	attempt: ReviewFollowUpAttempt,
	isAnswerRevealed: boolean,
): AssistantReviewAttemptContext | undefined {
	if (!isAnswerRevealed || attempt.typedAnswer.trim() === "") return undefined;
	return toReviewAttemptContext(attempt);
}

/**
 * How far to scroll the card down so the bottom of `target` (the type-in
 * grading with its Missing list) sits above the under-card panel, which
 * takes the bottom of the view. Only ever down: what the user reads above
 * stays put, and a target already in view needs nothing.
 */
export function revealBelowDelta(
	target: { bottom: number },
	view: { bottom: number },
): number {
	return Math.max(0, Math.ceil(target.bottom - view.bottom));
}
