import type { UIMessage } from "ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AssistantTaskActions } from "@true-recall/core/persistence/sqlite/modules/AssistantTaskActions";
import { AssistantThreadActions } from "@true-recall/core/persistence/sqlite/modules/AssistantThreadActions";
import type { SqliteStoreService } from "@true-recall/core/persistence/sqlite/SqliteStoreService";
import { BUILTIN_BASIC_ID } from "@true-recall/core/types/note.types";

import { autoApplyProposals } from "@true-recall/obsidian/features/ai-chat/engine/auto-apply";
import {
	addProposedCards,
	applyCardEdit,
	revertCardEdit,
} from "@true-recall/obsidian/features/ai-chat/engine/chat-apply";
import { readCardFields } from "@true-recall/obsidian/features/ai-chat/engine/chat-tools";
import { registerDraftCard } from "@true-recall/obsidian/features/ai-chat/engine/draft-cards";
import { importAssistantInbox } from "@true-recall/obsidian/features/ai-chat/engine/import-assistant-inbox";
import { isAiChatAvailable } from "@true-recall/obsidian/features/ai-chat/open-ai-chat";
import type TrueRecallPlugin from "@true-recall/obsidian/main";

import {
	createTestContext,
	type TestContext,
} from "../../../../core/tests/persistence/sqlite/__setup__/test-database";
import { createMockChatPlugin } from "./mocks";

let ctx: TestContext;
let plugin: TrueRecallPlugin;
beforeEach(async () => {
	ctx = await createTestContext();
	plugin = createMockChatPlugin(ctx);
	vi.stubGlobal("activeWindow", { dispatchEvent: vi.fn() });
});
afterEach(() => {
	ctx.close();
	vi.unstubAllGlobals();
});

async function addCard(): Promise<string> {
	const [id] = await addProposedCards(
		plugin,
		[{ question: "Question", answer: "Answer" }],
		{},
	);
	if (!id) throw new Error("card not created");
	return id;
}

describe("AI chat availability", () => {
	it.each([
		["own OpenRouter key", { proKey: undefined }, true],
		["Pro", { providerType: "pro" as const }, true],
		["no key", { proKey: undefined, openRouterApiKey: "" }, false],
		["switched off", { pluginStates: { "ai-assistant": false } }, false],
	])("%s", (_label, settings, available) => {
		Object.assign(plugin.settings, settings);
		expect(isAiChatAvailable(plugin)).toBe(available);
	});
});

describe("draft cards", () => {
	function openEditor(fields: Record<string, string>) {
		const editor = { fields };
		const { cardId, unregister } = registerDraftCard({
			noteType: { name: "Basic", fields: ["Front", "Back"] },
			getFields: () => editor.fields,
			applyFields: (next) => {
				editor.fields = { ...editor.fields, ...next };
			},
		});
		return { editor, cardId, unregister };
	}

	it("fills the open editor, not the collection, and can be undone", () => {
		const { editor, cardId } = openEditor({ Front: "Question" });
		const before = readCardFields(plugin, cardId)?.fields ?? {};
		expect(before).toEqual({ Front: "Question", Back: "" });

		const result = applyCardEdit(plugin, cardId, { Back: "Answer" }, before);
		expect(editor.fields).toEqual({ Front: "Question", Back: "Answer" });
		expect(ctx.cards.getAll()).toEqual([]);

		if (!result.ok) throw new Error(result.error);
		revertCardEdit(plugin, cardId, "", result.before, result.after);
		expect(editor.fields.Back).toBe("");
	});

	it("does not overwrite what the user typed meanwhile, nor a closed editor", () => {
		const { editor, cardId, unregister } = openEditor({ Front: "Q", Back: "" });
		const before = { Front: "Q", Back: "" };
		editor.fields = { Front: "Q", Back: "typed" };
		expect(applyCardEdit(plugin, cardId, { Back: "AI" }, before)).toEqual({
			ok: false,
			error: "changed",
		});
		unregister();
		expect(applyCardEdit(plugin, cardId, { Back: "AI" }, before)).toEqual({
			ok: false,
			error: "missing",
		});
	});
});

describe("presets that apply without asking", () => {
	const editMessage = (cardId: string, before: Record<string, string>) =>
		[
			{
				id: "a1",
				role: "assistant",
				parts: [
					{
						type: "tool-propose_card_edit",
						toolCallId: "call-1",
						state: "output-available",
						input: { cardId, fields: [{ field: "Back", value: "Better" }] },
						output: { before },
					},
				],
			},
		] as unknown as UIMessage[];

	it.each([
		[true, "Better"],
		[false, "Answer"],
	])("autoApply %s leaves the answer as %s", async (autoApply, expected) => {
		const cardId = await addCard();
		const before = readCardFields(plugin, cardId)?.fields ?? {};
		const decide = vi.fn();

		await autoApplyProposals(
			plugin,
			{ preset: { name: "P", instruction: "", autoApply } },
			editMessage(cardId, before),
			{},
			decide,
		);

		expect(readCardFields(plugin, cardId)?.fields.Back).toBe(expected);
		expect(decide).toHaveBeenCalledTimes(autoApply ? 1 : 0);
	});

	it("leaves the proposal open when the card changed meanwhile", async () => {
		const cardId = await addCard();
		const decide = vi.fn();

		await autoApplyProposals(
			plugin,
			{ preset: { name: "P", instruction: "", autoApply: true } },
			editMessage(cardId, { Front: "Question", Back: "an older answer" }),
			{},
			decide,
		);

		expect(readCardFields(plugin, cardId)?.fields.Back).toBe("Answer");
		expect(decide).not.toHaveBeenCalled();
	});
});

describe("importAssistantInbox", () => {
	function store(): SqliteStoreService {
		return Object.assign(plugin.cardStore as object, {
			assistantThreads: new AssistantThreadActions(ctx.db as never),
			assistantTasks: new AssistantTaskActions(ctx.db as never),
			transaction: <T>(run: () => T) => run(),
		}) as SqliteStoreService;
	}

	function insertThread(id: string, state: string, proposals: unknown[]): void {
		ctx.db.run(
			`INSERT INTO assistant_threads (id, title, context_json, state, messages_json,
				manifest_json, revisions_json, revision, created_at, updated_at)
			 VALUES (?, 'Old thread', '{}', ?, ?, ?, '[]', 1, 1000, 1000)`,
			[
				id,
				state,
				JSON.stringify([{ id: "m1", role: "user", content: "Make cards" }]),
				JSON.stringify({ proposals, citations: [] }),
			],
		);
	}

	const newCard = {
		id: "p1",
		status: "proposed",
		type: "create_card",
		noteTypeId: BUILTIN_BASIC_ID,
		fields: { Front: "Q", Back: "A" },
	};

	it("moves waiting proposals into the chat once, and nothing else", async () => {
		const cardId = await addCard();
		insertThread("t1", "inbox", [
			newCard,
			{ ...newCard, id: "p2", status: "applied" },
			{
				id: "p3",
				status: "proposed",
				type: "update_card",
				cardId,
				noteId: "n",
				fields: { Back: "Better" },
				previousFields: { Front: "Question", Back: "Answer" },
			},
			{
				id: "p4",
				status: "proposed",
				type: "append_to_note",
				path: "N.md",
				markdown: "Section to keep",
			},
		]);
		insertThread("t2", "archived", [newCard]);
		insertThread("t3", "active", [newCard]);

		expect(importAssistantInbox(store())).toBe(2);
		expect(store().aiChats.pendingTotal()).toBe(3);

		const chat = store()
			.aiChats.list()
			.find((c) => c.id === "inbox-t1");
		expect(chat?.pendingCount).toBe(2);
		expect(JSON.stringify(store().aiChats.get(chat?.id ?? ""))).toContain(
			"Section to keep",
		);
		expect(importAssistantInbox(store())).toBe(0);
		expect(store().aiChats.list()).toHaveLength(2);
	});
});
