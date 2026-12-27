import type { UIMessage } from "ai";

import type {
	AssistantContext,
	AssistantManifest,
	AssistantProposal,
	AssistantTask,
} from "@true-recall/core/ai/assistant";
import type { SqliteStoreService } from "@true-recall/core/persistence/sqlite";
import { BUILTIN_BASIC_ID } from "@true-recall/core/types/note.types";

import { type ChatContext, chatTitle, shorten } from "./chat-context";
import { countPending } from "./proposals";

type Part = UIMessage["parts"][number];

function toolPart(
	callId: string,
	tool: string,
	input: unknown,
	output: unknown,
) {
	return {
		type: `tool-${tool}`,
		toolCallId: callId,
		state: "output-available",
		input,
		output,
	} as Part;
}

function text(value: string): Part {
	return { type: "text", text: value };
}

function fieldLines(fields: Record<string, string>): string {
	return Object.entries(fields)
		.map(([name, value]) => `**${name}:** ${value}`)
		.join("\n\n");
}

/** Proposals the chat can act on become proposals; the rest stays readable text. */
function proposalPart(proposal: AssistantProposal): Part {
	switch (proposal.type) {
		case "create_card": {
			const [question = "", answer = ""] = Object.values(proposal.fields);
			return proposal.noteTypeId === BUILTIN_BASIC_ID
				? toolPart(
						proposal.id,
						"propose_cards",
						{
							notePath: proposal.sourcePath,
							cards: [{ question, answer }],
						},
						{ shown: 1 },
					)
				: text(`New card\n\n${fieldLines(proposal.fields)}`);
		}
		case "update_card":
			return toolPart(
				proposal.id,
				"propose_card_edit",
				{
					cardId: proposal.cardId,
					fields: Object.entries(proposal.fields).map(([field, value]) => ({
						field,
						value,
					})),
				},
				{ before: proposal.previousFields },
			);
		case "update_draft":
			return text(`Card draft\n\n${fieldLines(proposal.fields)}`);
		case "append_to_note":
			return text(`For the note ${proposal.path}\n\n${proposal.markdown}`);
		case "create_note":
			return text(`New note: ${proposal.title}\n\n${proposal.markdown}`);
		case "insert_diagram":
			return text(`\`\`\`${proposal.format}\n${proposal.code}\n\`\`\``);
		case "attach_images":
			return text(
				proposal.candidates
					.map((image) => `- [${image.title ?? image.url}](${image.url})`)
					.join("\n"),
			);
		default:
			// A type this version does not know: keep its content readable.
			return text(`\`\`\`json\n${JSON.stringify(proposal, null, 2)}\n\`\`\``);
	}
}

function resultParts(manifest: AssistantManifest | undefined): Part[] {
	if (!manifest) return [];
	const { factCheck, finalText } = manifest;
	return [
		...(factCheck
			? [
					text(
						[
							`**${factCheck.verdict}** (${factCheck.confidence} confidence)`,
							factCheck.summary,
							...(factCheck.evidence ?? []).map(
								(source) => `- [${source.title ?? source.url}](${source.url})`,
							),
						].join("\n\n"),
					),
				]
			: []),
		...(finalText ? [text(finalText)] : []),
		...(manifest.proposals ?? [])
			.filter((proposal) => proposal.status === "proposed")
			.map(proposalPart),
	];
}

function chatContext(context: AssistantContext): ChatContext {
	const path =
		context.card?.sourceNotePath ??
		context.source?.path ??
		context.activeNotePath;
	const title = path?.split("/").pop()?.replace(/\.md$/, "");
	return {
		...(path && title ? { note: { path, title } } : {}),
		...(context.card
			? {
					card: {
						id: context.card.cardId,
						label: shorten(context.card.question, 60),
					},
				}
			: {}),
	};
}

interface OldConversation {
	id: string;
	title: string;
	context: AssistantContext;
	manifest?: AssistantManifest;
	messages: { role: "user" | "assistant"; content: string }[];
	createdAt: number;
}

function fromTask(task: AssistantTask): OldConversation {
	return {
		id: task.id,
		title: "",
		context: task.context,
		manifest: task.manifest,
		messages: [{ role: "user", content: task.instruction }],
		createdAt: task.createdAt,
	};
}

/** Saves the conversation as a chat; false when it has no result to keep. */
function saveAsChat(store: SqliteStoreService, old: OldConversation): boolean {
	const result = resultParts(old.manifest);
	if (result.length === 0) return false;
	const messages: UIMessage[] = old.messages.map((message, index) => ({
		id: `${old.id}-${index}`,
		role: message.role,
		parts: [text(message.content)],
	}));
	messages.push({ id: `${old.id}-result`, role: "assistant", parts: result });
	const context = chatContext(old.context);
	store.aiChats.save({
		id: `inbox-${old.id}`,
		title: old.title || chatTitle(old.messages[0]?.content ?? "", context),
		context: { ...context },
		messages,
		decisions: {},
		pendingCount: countPending(messages, {}),
		createdAt: old.createdAt,
		updatedAt: old.createdAt,
	});
	return true;
}

/**
 * Moves what was waiting in the old AI assistant into the chat history, so no
 * unanswered proposal is lost with it. Runs on every start and does nothing
 * once every old conversation is closed. One that cannot be converted stays as
 * it is: this runs while the plugin loads, so it must never throw.
 */
export function importAssistantInbox(store: SqliteStoreService): number {
	let imported = 0;
	const move = (
		read: () => OldConversation | null,
		close: () => void,
		id: string,
	) => {
		try {
			store.transaction(() => {
				const old = read();
				if (old && saveAsChat(store, old)) imported++;
				close();
			});
		} catch (error) {
			console.warn(`[True Recall] Could not import AI thread ${id}:`, error);
		}
	};
	const { assistantThreads: threads, assistantTasks: tasks } = store;
	for (const id of threads.listOpenIds()) {
		move(
			() => threads.getById(id),
			() => threads.archive(id),
			id,
		);
	}
	for (const id of tasks.listFinishedIdsWithoutThread()) {
		move(
			() => {
				const task = tasks.getById(id);
				return task ? fromTask(task) : null;
			},
			() => tasks.archive(id),
			id,
		);
	}
	return imported;
}
