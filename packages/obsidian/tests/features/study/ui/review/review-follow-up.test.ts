import { describe, expect, it } from "vitest";

import type { SemanticGradingResult } from "@true-recall/core/types";

import {
	hasGradingGaps,
	revealBelowDelta,
	revealedReviewAttempt,
} from "../../../../../src/features/study/ui/review/helpers/review-follow-up";
import { getCardColumnMaxWidth } from "../../../../../src/features/study/ui/review/helpers/review-width";

const RESULT: SemanticGradingResult = {
	verdict: "partial",
	teacherComment: "Half right.",
	covered: ["transport layer"],
	missing: ["connection-oriented"],
	errors: [],
	suggestedRating: "hard",
};

describe("revealedReviewAttempt", () => {
	it("gives the typed answer and grading once the answer is revealed", () => {
		expect(
			revealedReviewAttempt(
				{ typedAnswer: " a transport thing ", semanticResult: RESULT },
				true,
			),
		).toEqual({
			typedAnswer: "a transport thing",
			verdict: "partial",
			teacherComment: "Half right.",
			covered: ["transport layer"],
			missing: ["connection-oriented"],
			errors: [],
		});
	});

	it("gives nothing before the reveal or without a typed answer", () => {
		expect(
			revealedReviewAttempt(
				{ typedAnswer: "guess", semanticResult: RESULT },
				false,
			),
		).toBeUndefined();
		expect(
			revealedReviewAttempt({ typedAnswer: "   ", semanticResult: null }, true),
		).toBeUndefined();
	});
});

describe("hasGradingGaps", () => {
	it("shows Cards from gaps when something was missed or wrong", () => {
		expect(hasGradingGaps(RESULT)).toBe(true);
		expect(hasGradingGaps({ missing: [], errors: ["U = R"] })).toBe(true);
	});

	it("hides it without gaps or without a grading", () => {
		expect(hasGradingGaps({ missing: [], errors: [] })).toBe(false);
		expect(hasGradingGaps({ missing: ["  "], errors: [""] })).toBe(false);
		expect(hasGradingGaps(null)).toBe(false);
		expect(hasGradingGaps(undefined)).toBe(false);
	});
});

describe("revealBelowDelta", () => {
	it("scrolls down by how much the grading ends below the card area", () => {
		expect(revealBelowDelta({ bottom: 520.2 }, { bottom: 400 })).toBe(121);
	});

	it("never scrolls when the grading is already in view, or up", () => {
		expect(revealBelowDelta({ bottom: 400 }, { bottom: 400 })).toBe(0);
		expect(revealBelowDelta({ bottom: 120 }, { bottom: 400 })).toBe(0);
	});
});

describe("getCardColumnMaxWidth", () => {
	const card = { question: "Q", answer: "A" };

	it("follows the review width setting on desktop", () => {
		expect(getCardColumnMaxWidth(card, "default", false)).toBe("48rem");
		expect(getCardColumnMaxWidth(card, "wide", false)).toBe("64rem");
	});

	it("is the full width on phones and for handwriting embeds", () => {
		expect(getCardColumnMaxWidth(card, "default", true)).toBe("100%");
		expect(
			getCardColumnMaxWidth(
				{ question: "![InkDrawing](x.svg)", answer: "A" },
				"narrow",
				false,
			),
		).toBe("100%");
	});
});
