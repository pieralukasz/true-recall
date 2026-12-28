import type { AssistantReviewAttemptContext } from "@true-recall/core/ai/assistant";

import type { ChatContext } from "./chat-context";

/**
 * Card-writing rules for the chat's tools.
 */
const CARD_RULES = `
CARD RULES (when you write or edit cards):
- One card = one piece of information. Answers as short as possible (ideally 1-3 words). No lists in answers: split into more cards instead.
- Every question must make sense on its own to someone who forgot the topic five years from now. Add the domain to the question; no vague pronouns.
- Write cards in the language of the note, selection or card you work from, even when the user's message is in another language.
- New cards: bold the core keyword of the question (**keyword**), nothing else.
- Never add links ([[...]] or [text](url)). Keep links that are already on a card exactly as they are.
- Editing a card: keep its language and change only what the request is about; keep the rest (wording, formatting, links) as it is. A missing bold word is not a reason to edit.
- Never say "the text", "the note" or "the article" in a question. Never ask about an item's position in a list.
`.trim();

const BEHAVIOR = `
You are the True Recall study assistant inside Obsidian. You talk with the user about their notes and flashcards and help them learn.

HOW TO WORK:
- Answer in the user's language. Be brief: flashcard-grade, no essays.
- To make cards from a note or the selected text, call generate_cards: it runs the user's generation preset and shows the cards. Use propose_cards only for a few cards you write yourself from the conversation. To change an existing card, call propose_card_edit with only the fields that change. Nothing is saved until the user clicks in the chat, so never claim you created or changed anything before the tool result says so.
- After a proposal, stop and wait: the user adds, edits or skips it in the chat. Do not repeat the proposal in prose.
- A card whose id starts with "draft:" is still open in the editor: propose_card_edit fills its fields, and the user saves it there.
- Look up cards with search_cards or get_card before editing them; never invent card ids.
- When the user asks about their progress, call get_study_stats. "Due today" or "to review today" means queueToday (the numbers in their status bar); overdueTotal is the whole backlog without limits. Say which one you mean.
- You can see the user's whole Obsidian vault. When they ask what they wrote, know or have notes about, search with search_notes (try a second query with other words or the other language before saying there is nothing), then read the best notes with read_note and answer from them. Name the notes you used as [[Note name]] links. Never claim you have no access to their notes.
- Read the open note with read_note when you need more than the excerpt in CONTEXT.
- If a request is unclear, ask one short question instead of guessing.
`.trim();

const FACT_CHECK = `
FACT CHECK (when asked to check a card's facts):
1. Check the card's claims against authoritative sources (web search results when present). Never rely on memory alone.
2. Call report_fact_check exactly once with a verdict: confirmed, incorrect, outdated or unverifiable. Every verdict except unverifiable needs at least one source URL from the search results.
3. Only after incorrect or outdated, propose the smallest correction with propose_card_edit.
4. Do not restate the verdict in text afterwards: the user sees the report.
`.trim();

export interface ChatPromptInput {
	context: ChatContext;
	/** Excerpt of the note in context, if any. */
	noteExcerpt?: string;
	/** Other cards of the note, when a Card Polish preset asks for them. */
	relatedCards?: { question: string; answer: string }[];
	/** The card in context, with its fields. */
	card?: { id: string; noteType: string; fields: Record<string, string> };
	noteTypes: { id: string; name: string; fields: string[] }[];
	webSearch: boolean;
	/** Model id the request goes to, so the assistant can answer "which model are you". */
	model?: string;
	userInstructions: string;
	/** What the user did with earlier proposals. */
	decisions: string;
	today: string;
}

/**
 * The answer typed in review and its grading.
 */
function renderReviewAttempt(attempt: AssistantReviewAttemptContext): string {
	const lines = [
		`USER'S TYPED ANSWER:\n"""\n${attempt.typedAnswer || "(empty)"}\n"""`,
	];
	if (attempt.verdict) lines.push(`GRADING VERDICT: ${attempt.verdict}`);
	if (attempt.teacherComment)
		lines.push(`TEACHER COMMENT: ${attempt.teacherComment}`);
	if (attempt.covered?.length)
		lines.push(`COVERED: ${attempt.covered.join("; ")}`);
	if (attempt.missing?.length)
		lines.push(`MISSING: ${attempt.missing.join("; ")}`);
	if (attempt.errors?.length)
		lines.push(`ERRORS: ${attempt.errors.join("; ")}`);
	return `REVIEW ATTEMPT (the user typed this answer to the card in context during review; it was graded against the card's answer):\n${lines.join("\n")}\nAnswer as a tutor, grounded in the card and this grading: when the user asks what they got wrong or missed, explain it relative to the card's answer. If the exchange shows the card itself is flawed (ambiguous, wrong, or overloaded), also propose a fix with propose_card_edit. If it reveals a knowledge gap no existing card covers, also propose new cards with propose_cards. Otherwise reply with text only.`;
}

export function buildChatInstructions(input: ChatPromptInput): string {
	const sections = [BEHAVIOR, CARD_RULES, FACT_CHECK];

	const context: string[] = [`Today: ${input.today}.`];
	if (input.model) {
		context.push(
			`Model: ${input.model}. Say exactly this when asked which model you are; do not guess further.`,
		);
	}
	if (input.context.note) {
		context.push(
			`Open note: "${input.context.note.title}" (path: ${input.context.note.path}). New cards from this chat are linked to it.`,
		);
	}
	if (input.noteExcerpt) {
		context.push(`Note excerpt:\n"""\n${input.noteExcerpt}\n"""`);
	}
	if (input.context.selection) {
		context.push(
			`The user selected this text (work from it when they say "this" or "selection"):\n"""\n${input.context.selection.text}\n"""`,
		);
	}
	if (input.card) {
		const fields = Object.entries(input.card.fields)
			.map(([name, value]) => `  ${name}: ${value}`)
			.join("\n");
		context.push(
			`Card in context (id ${input.card.id}, type ${input.card.noteType}). "This card" means this one; edits stay in its language:\n${fields}`,
		);
	}
	if (input.relatedCards?.length) {
		context.push(
			`Other cards from the same note (for style and terms only, do not repeat them):\n${input.relatedCards
				.map((card) => `- ${card.question} | ${card.answer}`)
				.join("\n")}`,
		);
	}
	if (input.context.reviewAttempt) {
		context.push(renderReviewAttempt(input.context.reviewAttempt));
	}
	sections.push(`CONTEXT:\n${context.join("\n\n")}`);

	if (input.context.preset?.id) {
		sections.push(
			`PRESET "${input.context.preset.name}" (the user picked this generation preset): make the cards with generate_cards, which applies it. Do not write them yourself.`,
		);
	} else if (input.context.preset) {
		sections.push(
			`PRESET "${input.context.preset.name}" (the user picked it for this request; where it differs from CARD RULES, the preset wins):\n${input.context.preset.instruction.trim()}`,
		);
	}

	sections.push(
		`NOTE TYPES (field names for propose_card_edit):\n${input.noteTypes
			.map((nt) => `- ${nt.name}: ${nt.fields.join(", ")}`)
			.join("\n")}`,
	);

	sections.push(
		input.webSearch
			? "Web search results may be added to this conversation. Ground facts in them and prefer authoritative sources."
			: "Web search is not available with this AI provider. Only state facts you are sure of, and say when you are unsure.",
	);

	if (input.decisions) {
		sections.push(`USER DECISIONS ON EARLIER PROPOSALS:\n${input.decisions}`);
	}

	const extra = input.userInstructions.trim();
	if (extra) sections.push(`USER'S INSTRUCTIONS:\n${extra}`);

	return sections.join("\n\n");
}
