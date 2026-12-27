import type { UIMessage } from "ai";

import type TrueRecallPlugin from "../../../main";
import { addProposedCards, applyCardEdit } from "./chat-apply";
import type { ChatContext } from "./chat-context";
import { findDuplicateProposals } from "./duplicate-cards";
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
import { resolveNoteFile } from "./vault-index";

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
 * Undo. Everything else waits for the user: an edit of a card that changed
 * meanwhile, a split that would drop facts because its new cards are missing or
 * already exist, new cards for a note other than the preset card's.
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
		proposalCallIds([answer], policy).filter((callId) => !decisions[callId]),
	);
	const newCards = (part: ToolPart) =>
		(part.input as ProposeCardsInput).cards
			.map(normalizeCard)
			.filter((card) => card.question.trim() !== "");
	const parts = answer.parts as ToolPart[];
	if (policy.mode === "split") {
		const facts = parts
			.filter(
				(part) =>
					part.type === "tool-propose_cards" && open.has(part.toolCallId ?? ""),
			)
			.flatMap((part) => (part.input as ProposeCardsInput).cards)
			.map(normalizeCard);
		// Adding skips cards that already exist, whatever their answer says, and
		// a card without a question or an answer holds no fact.
		const isWhole =
			facts.length > 0 &&
			facts.every((card) => card.question.trim() && card.answer.trim()) &&
			!findDuplicateProposals(plugin, context, facts).includes(true);
		if (!isWhole) return;
	}
	// New cards first: a card they repeat must still be found as it was, not as
	// the edit of the same answer leaves it.
	const isNewCards = (part: ToolPart) => part.type === "tool-propose_cards";
	const ordered = [
		...parts.filter(isNewCards),
		...parts.filter((part) => !isNewCards(part)),
	];
	for (const part of ordered) {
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
			const ownNote = context.note?.path;
			if (
				input.notePath &&
				(!ownNote ||
					resolveNoteFile(plugin.app, input.notePath)?.path !== ownNote)
			)
				continue;
			const cards = newCards(part);
			if (cards.length === 0) continue;
			const cardIds = await addProposedCards(plugin, cards, {
				notePath: ownNote,
				sourceText: context.selection?.text,
			});
			decide(callId, {
				kind: "cards-added",
				cardIds,
				added: cardIds.length,
				proposed: cards.length,
				at: Date.now(),
			});
			// A fact was not saved after all: the card keeps it until the user decides.
			if (policy.mode === "split" && cardIds.length < cards.length) return;
		}
	}
}
