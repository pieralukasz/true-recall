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
	proposalCallIds,
} from "./proposals";

interface ToolPart {
	type: string;
	toolCallId?: string;
	input?: unknown;
	output?: unknown;
}

/**
 * Applies the proposals a Card Polish preset may apply without asking
 * (`autoApply` for the edit, `autoApplyNewCards` for new cards). The result is
 * an ordinary decision, so the chat shows it as applied, with Undo. An edit of
 * a card that changed meanwhile stays open for the user.
 */
export async function autoApplyProposals(
	plugin: TrueRecallPlugin,
	context: ChatContext,
	messages: readonly UIMessage[],
	decisions: ProposalDecisions,
	decide: (callId: string, decision: ProposalDecision) => void,
): Promise<void> {
	const { preset } = context;
	if (!preset?.autoApply && !preset?.autoApplyNewCards) return;
	const open = new Set(
		proposalCallIds(messages).filter((callId) => !decisions[callId]),
	);
	const parts = messages.flatMap((message) => message.parts as ToolPart[]);
	for (const part of parts) {
		const callId = part.toolCallId;
		if (!callId || !open.has(callId)) continue;
		if (part.type === "tool-propose_card_edit" && preset.autoApply) {
			const input = part.input as ProposeCardEditInput;
			const before = (part.output as ProposeCardEditOutput).before ?? {};
			const outcome = applyCardEdit(
				plugin,
				input.cardId,
				editFields(input.fields),
				before,
			);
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
		if (part.type === "tool-propose_cards" && preset.autoApplyNewCards) {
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
