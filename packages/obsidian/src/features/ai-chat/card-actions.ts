import type { UIMessage } from "ai";
import { Menu } from "obsidian";

import type { AssistantReviewAttemptContext } from "@true-recall/core/ai/assistant";
import type { CardAIPreset, FSRSFlashcardItem } from "@true-recall/core/types";

import { runnableCardPolishPresets } from "@true-recall/obsidian/features/library/ui/panel/utils/card-polish.utils";
import { notify } from "@true-recall/obsidian/services/notification.service";
import { showMenuForEvent } from "@true-recall/obsidian/utils/menu-position";

import { t } from "../../i18n";
import type TrueRecallPlugin from "../../main";
import { applyCardEdit } from "./engine/chat-apply";
import {
	type ChatContext,
	noteContext,
	type PolishPolicy,
	shorten,
} from "./engine/chat-context";
import { isFactCheckAvailable } from "./engine/chat-model";
import { readCardFields } from "./engine/chat-tools";
import { buildGapCardsRequest } from "./engine/gap-cards";
import { changedFields } from "./engine/proposals";
import { isAiChatAvailable, openAiChat } from "./open-ai-chat";
import {
	resolveCardAIPolicy,
	runLocalCardTransform,
} from "@true-recall/plugins/shared/card-ai";

/**
 * Chat context for a card under review: the card, its source note and, after
 * a typed answer, that attempt with its grading.
 */
export function cardChatContext(
	plugin: TrueRecallPlugin,
	card: Pick<FSRSFlashcardItem, "id" | "question" | "sourceNotePath">,
	selectedText?: string,
	reviewAttempt?: AssistantReviewAttemptContext,
): ChatContext {
	const file = card.sourceNotePath
		? plugin.app.vault.getFileByPath(card.sourceNotePath)
		: null;
	return buildCardChatContext(
		card,
		noteContext(file),
		selectedText,
		reviewAttempt,
	);
}

/** {@link cardChatContext} without the vault lookup. */
export function buildCardChatContext(
	card: Pick<FSRSFlashcardItem, "id" | "question">,
	note: ChatContext["note"],
	selectedText?: string,
	reviewAttempt?: AssistantReviewAttemptContext,
): ChatContext {
	return {
		card: { id: card.id, label: shorten(card.question ?? "", 60) },
		...(note ? { note } : {}),
		...(selectedText?.trim()
			? { selection: { text: selectedText.trim(), notePath: note?.path } }
			: {}),
		...(reviewAttempt ? { reviewAttempt } : {}),
	};
}

/**
 * Where a card action shows its result: under the review card, in the chat
 * view, or only in the chat history (bulk runs).
 */
type ResultPlace = "under-card" | "chat" | "history";

/** The preset's own prompt plus the limits set by its options. */
function polishInstruction(prompt: string, policy: PolishPolicy): string {
	const rules = [
		{
			edit: "Edit this card only. Do not propose new cards.",
			split:
				"Turn this card into its first atomic fact with propose_card_edit and put every other fact into new cards with propose_cards.",
			spawn: "Leave this card as it is. Only propose new cards.",
		}[policy.mode],
		{
			all: "",
			question: "On this card, change only the first field.",
			answer: "On this card, change only the second field.",
			"empty-answer":
				"On this card, fill only the second field, and only if it is empty.",
		}[policy.fieldScope],
	].filter(Boolean);
	return `${prompt}\n\n${rules.join("\n")}`;
}

/** Runs a Card Polish preset on a card. */
export async function polishCard(
	plugin: TrueRecallPlugin,
	card: FSRSFlashcardItem,
	preset: CardAIPreset,
	place: ResultPlace,
): Promise<void> {
	const controller = plugin.aiChat;
	if (!controller) return;
	const { mode, fieldScope, executor } = resolveCardAIPolicy(preset);
	const polish: PolishPolicy = {
		mode,
		fieldScope,
		autoApply: preset.autoApply,
		autoApplyNewCards: preset.autoApplyNewCards ?? false,
		includeSourceNote: preset.includeSourceNote ?? false,
		includeRelatedCards: preset.includeRelatedCards ?? false,
	};
	const context: ChatContext = {
		...cardChatContext(plugin, card),
		preset: {
			name: preset.name,
			instruction: polishInstruction(preset.prompt, polish),
			polish,
		},
	};
	const title = `${preset.name}: ${shorten(card.question ?? "", 40)}`;
	const message = `Polish this card: ${preset.name}`;

	if (executor !== "ai") {
		const before = readCardFields(plugin, card.id)?.fields;
		if (!before) return;
		const after = runLocalCardTransform(executor, before, fieldScope);
		if (polish.autoApply) {
			applyCardEdit(plugin, card.id, after, before);
			return;
		}
		const changed = changedFields(before, after);
		if (changed.length === 0) return;
		const session = controller.addFinished({
			context,
			title,
			messages: localProposal(card.id, message, before, after, changed),
		});
		if (place === "under-card") controller.showUnderCard(card.id, session);
		if (place === "chat") await controller.continueInChat(session.id);
		return;
	}
	if (place === "under-card") {
		await controller.startForCard(card.id, { context, title, message });
		return;
	}
	const session = await controller.start({
		context,
		title,
		reveal: place === "chat",
	});
	await controller.send(session.id, message);
}

/** The edit of a preset that runs without AI, in the shape the chat shows. */
function localProposal(
	cardId: string,
	message: string,
	before: Record<string, string>,
	after: Record<string, string>,
	changed: string[],
): UIMessage[] {
	const id = crypto.randomUUID();
	return [
		{
			id: `${id}-user`,
			role: "user",
			parts: [{ type: "text", text: message }],
		},
		{
			id: `${id}-result`,
			role: "assistant",
			parts: [
				{
					type: "tool-propose_card_edit",
					toolCallId: id,
					state: "output-available",
					input: {
						cardId,
						fields: changed.map((field) => ({
							field,
							value: after[field] ?? "",
						})),
					},
					output: { before },
				},
			],
		},
	];
}

/** One request at a time, so a big selection does not run into rate limits. */
export async function polishCards(
	plugin: TrueRecallPlugin,
	cards: readonly FSRSFlashcardItem[],
	preset: CardAIPreset,
): Promise<void> {
	for (const card of cards) await polishCard(plugin, card, preset, "history");
	const waiting = plugin.aiChat?.pendingTotal() ?? 0;
	notify().success(
		waiting > 0
			? `${preset.name}: done. ${waiting} waiting for you in the AI chat history.`
			: `${preset.name}: done.`,
	);
}

/** Fact check with web sources. */
export function factCheckCard(
	plugin: TrueRecallPlugin,
	card: FSRSFlashcardItem,
	place: "under-card" | "chat",
): void {
	const options = {
		context: cardChatContext(plugin, card),
		factCheck: true,
		message: "Check the facts on this card.",
	};
	void (place === "chat"
		? plugin.aiChat?.start(options)
		: plugin.aiChat?.startForCard(card.id, options));
}

/** A saved quick action ("Fill the answer"), run under the card. */
export function runQuickAction(
	plugin: TrueRecallPlugin,
	card: FSRSFlashcardItem,
	action: { name: string; instruction: string },
): void {
	void plugin.aiChat?.startForCard(card.id, {
		context: cardChatContext(plugin, card),
		message: action.instruction,
		title: action.name,
	});
}

/**
 * A question typed after the answer, answered under the card. With a typed
 * answer, the model also gets that attempt and its grading.
 */
export function askAboutCard(
	plugin: TrueRecallPlugin,
	card: FSRSFlashcardItem,
	question: string,
	reviewAttempt?: AssistantReviewAttemptContext,
): void {
	void plugin.aiChat?.startForCard(card.id, {
		context: cardChatContext(plugin, card, undefined, reviewAttempt),
		message: question,
	});
}

/**
 * "Cards from gaps": new cards for what the typed answer missed or got wrong,
 * under the card. A plain chat run (chat_task "chat"), so the model can call
 * search_cards before proposing and may propose nothing.
 */
export function cardsFromGaps(
	plugin: TrueRecallPlugin,
	card: FSRSFlashcardItem,
	reviewAttempt: AssistantReviewAttemptContext,
): void {
	void plugin.aiChat?.startForCard(card.id, {
		context: cardChatContext(plugin, card, undefined, reviewAttempt),
		message: buildGapCardsRequest(reviewAttempt),
		title: t("Cards from gaps"),
	});
}

/**
 * The review's AI menu: Card Polish presets, fact check, and "ask" (opens the
 * chat). Results of the first two show under the card.
 */
export function showCardAiMenu(
	plugin: TrueRecallPlugin,
	card: FSRSFlashcardItem,
	event: MouseEvent | KeyboardEvent,
): void {
	const menu = new Menu();
	for (const preset of runnableCardPolishPresets(plugin.settings)) {
		menu.addItem((item) =>
			item
				.setTitle(preset.name)
				.setIcon("wand")
				.onClick(() => void polishCard(plugin, card, preset, "under-card")),
		);
	}
	menu.addSeparator();
	// Needs web search (Pro or OpenRouter): without it the model cites memory.
	if (isFactCheckAvailable(plugin.settings)) {
		menu.addItem((item) =>
			item
				.setTitle("Check the facts")
				.setIcon("search-check")
				.onClick(() => factCheckCard(plugin, card, "under-card")),
		);
	}
	if (isAiChatAvailable(plugin)) {
		menu.addItem((item) =>
			item
				.setTitle("Ask about this card")
				.setIcon("message-square")
				.onClick(
					() =>
						void openAiChat(plugin, { context: cardChatContext(plugin, card) }),
				),
		);
	}
	showMenuForEvent(menu, event);
}
