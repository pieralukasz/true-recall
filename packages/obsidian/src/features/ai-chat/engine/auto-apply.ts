import type { UIMessage } from "ai";

import type TrueRecallPlugin from "../../../main";
import { addProposedCards, applyCardEdit } from "./chat-apply";
import type { ChatContext } from "./chat-context";
import {
	editFields,
	normalizeCard,
	type ProposalDecision,
	type ProposalDecisions,
	type ProposeCardEditInput,
	type ProposeCardEditOutput,
	type ProposeCardsInput,
	permittedChanges,
	proposalCallIds,
} from "./proposals";

interface ToolPart {
	type: string;
	toolCallId?: string;
	input?: unknown;
	output?: unknown;
}

/**
 * Applies what a Card Polish preset may apply without asking, from the answer
 * that just finished: the edit of the card the preset ran on, and new cards.
 * The result is an ordinary decision, so the chat shows it as applied, with
 * Undo. Everything else waits for the user, an edit of a card that changed
 * meanwhile included.
 */
export async function autoApplyProposals(
	plugin: TrueRecallPlugin,
	context: ChatContext,
	answer: UIMessage,
	decisions: ProposalDecisions,
	decide: (callId: string, decision: ProposalDecision) => void,
): Promise<void> {
	const policy = context.preset?.polish;
	if (!policy) return;
	const open = new Set(
		proposalCallIds([answer]).filter((callId) => !decisions[callId]),
	);
	for (const part of answer.parts as ToolPart[]) {
		const callId = part.toolCallId;
		if (!callId || !open.has(callId)) continue;
		if (
			part.type === "tool-propose_card_edit" &&
			policy.autoApply &&
			policy.mode !== "spawn"
		) {
			const input = part.input as ProposeCardEditInput;
			if (input.cardId !== context.card?.id) continue;
			const before = (part.output as ProposeCardEditOutput).before ?? {};
			const changes = permittedChanges(
				policy,
				before,
				editFields(input.fields),
			);
			if (Object.keys(changes).length === 0) continue;
			const outcome = applyCardEdit(plugin, input.cardId, changes, before);
			if (!outcome.ok) continue;
			decide(callId, {
				kind: "edit-applied",
				noteId: outcome.noteId,
				cardId: input.cardId,
				before: outcome.before,
				after: outcome.after,
				at: Date.now(),
			});
		}
		if (
			part.type === "tool-propose_cards" &&
			policy.autoApplyNewCards &&
			policy.mode !== "edit"
		) {
			const input = part.input as ProposeCardsInput;
			const cards = input.cards
				.map(normalizeCard)
				.filter((card) => card.question.trim() !== "");
			const cardIds = await addProposedCards(plugin, cards, {
				notePath: input.notePath ?? context.note?.path,
				sourceText: context.selection?.text,
			});
			decide(callId, {
				kind: "cards-added",
				cardIds,
				added: cardIds.length,
				proposed: cards.length,
				at: Date.now(),
			});
		}
	}
}
