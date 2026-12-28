import { isCardBuried } from "@true-recall/core/helpers/card-state";

import type { BrowserCard, StateFilterValue } from "../types";

export const CARD_STATES: readonly StateFilterValue[] = [
	"new",
	"learning",
	"review",
	"relearning",
	"suspended",
	"buried",
];

export const STATE_NAMES: Record<StateFilterValue, string> = {
	new: "New",
	learning: "Learning",
	review: "Review",
	relearning: "Relearning",
	suspended: "Suspended",
	buried: "Buried",
};

/** Suspended and buried win over the state the scheduler sees. */
export function cardStateOf(
	card: Pick<BrowserCard, "state" | "suspended" | "buriedUntil">,
): StateFilterValue {
	if (card.suspended) return "suspended";
	if (isCardBuried(card.buriedUntil)) return "buried";
	return CARD_STATES[card.state] ?? "new";
}
