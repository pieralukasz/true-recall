import type { UIMessage } from "ai";

import type {
	AssistantContext,
	AssistantManifest,
	AssistantProposal,
	AssistantTask,
	AssistantThread,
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
							...factCheck.evidence.map(
								(source) => `- [${source.title ?? source.url}](${source.url})`,
							),
						].join("\n\n"),
					),
				]
			: []),
		...(finalText ? [text(finalText)] : []),
		...manifest.proposals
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

interface InboxItem {
	id: string;
	title: string;
	context: AssistantContext;
	manifest?: AssistantManifest;
	messages: { role: "user" | "assistant"; content: string }[];
	createdAt: number;
}

const fromThread = (thread: AssistantThread): InboxItem => thread;

const fromTask = (task: AssistantTask): InboxItem => ({
	id: task.id,
	title: "",
	context: task.context,
	manifest: task.manifest,
	messages: [{ role: "user", content: task.instruction }],
	createdAt: task.createdAt,
});

/**
 * Moves what was waiting in the old AI assistant into the chat history, so no
 * unanswered proposal is lost with it. Runs on every start and does nothing
 * once every old thread is closed.
 */
export function importAssistantInbox(store: SqliteStoreService): number {
	const threads = store.assistantThreads.listOpen();
	const tasks = store.assistantTasks.listFinishedWithoutThread();
	if (threads.length + tasks.length === 0) return 0;

	let imported = 0;
	store.transaction(() => {
		for (const item of [...threads.map(fromThread), ...tasks.map(fromTask)]) {
			const result = resultParts(item.manifest);
			if (result.length === 0) continue;
			const messages: UIMessage[] = item.messages.map((message, index) => ({
				id: `${item.id}-${index}`,
				role: message.role,
				parts: [text(message.content)],
			}));
			messages.push({
				id: `${item.id}-result`,
				role: "assistant",
				parts: result,
			});
			const context = chatContext(item.context);
			store.aiChats.save({
				id: `inbox-${item.id}`,
				title:
					item.title || chatTitle(item.messages[0]?.content ?? "", context),
				context: { ...context },
				messages,
				decisions: {},
				pendingCount: countPending(messages, {}),
				createdAt: item.createdAt,
				updatedAt: item.createdAt,
			});
			imported++;
		}
		for (const thread of threads) store.assistantThreads.archive(thread.id);
		for (const task of tasks) store.assistantTasks.deleteById(task.id);
	});
	return imported;
}
