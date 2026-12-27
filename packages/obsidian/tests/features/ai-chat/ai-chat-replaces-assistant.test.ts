import type { UIMessage } from "ai";
import { TFile } from "obsidian";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AssistantTaskActions } from "@true-recall/core/persistence/sqlite/modules/AssistantTaskActions";
import { AssistantThreadActions } from "@true-recall/core/persistence/sqlite/modules/AssistantThreadActions";
import type { SqliteStoreService } from "@true-recall/core/persistence/sqlite/SqliteStoreService";
import {
	BUILTIN_BASIC_ID,
	BUILTIN_CLOZE_ID,
} from "@true-recall/core/types/note.types";

import { AiChatController } from "@true-recall/obsidian/features/ai-chat/chat-controller";
import { autoApplyProposals } from "@true-recall/obsidian/features/ai-chat/engine/auto-apply";
import {
	addProposedCards,
	applyCardEdit,
	revertCardEdit,
} from "@true-recall/obsidian/features/ai-chat/engine/chat-apply";
import type {
	ChatContext,
	PolishPolicy,
} from "@true-recall/obsidian/features/ai-chat/engine/chat-context";
import { readCardFields } from "@true-recall/obsidian/features/ai-chat/engine/chat-tools";
import { registerDraftCard } from "@true-recall/obsidian/features/ai-chat/engine/draft-cards";
import { importAssistantInbox } from "@true-recall/obsidian/features/ai-chat/engine/import-assistant-inbox";
import {
	countPending,
	pickCards,
} from "@true-recall/obsidian/features/ai-chat/engine/proposals";
import { isAiChatAvailable } from "@true-recall/obsidian/features/ai-chat/open-ai-chat";
import type TrueRecallPlugin from "@true-recall/obsidian/main";

import {
	createTestContext,
	type TestContext,
} from "../../../../core/tests/persistence/sqlite/__setup__/test-database";
import { createMockChatPlugin, createMockChatResponse } from "./mocks";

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

async function addCard(question = "Question"): Promise<string> {
	const [id] = await addProposedCards(
		plugin,
		[{ question, answer: "Answer" }],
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
			getNoteType: () => ({ name: "Basic", fields: ["Front", "Back"] }),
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
	const POLICY: PolishPolicy = {
		mode: "edit",
		fieldScope: "all",
		autoApply: true,
		autoApplyNewCards: false,
		includeSourceNote: false,
		includeRelatedCards: false,
	};

	const editAnswer = (cardId: string, before: Record<string, string>) =>
		({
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
		}) as unknown as UIMessage;

	/** Runs the preset on `contextCard` and returns the answer field of `cardId`. */
	async function run(options: {
		cardId: string;
		contextCard?: string;
		policy?: Partial<PolishPolicy>;
		before?: Record<string, string>;
	}) {
		const { cardId } = options;
		const decide = vi.fn();
		await autoApplyProposals(
			plugin,
			{
				card: { id: options.contextCard ?? cardId },
				preset: {
					name: "P",
					instruction: "",
					polish: { ...POLICY, ...options.policy },
				},
			},
			editAnswer(
				cardId,
				options.before ?? readCardFields(plugin, cardId)?.fields ?? {},
			),
			{},
			decide,
		);
		return {
			back: readCardFields(plugin, cardId)?.fields.Back,
			decisions: decide.mock.calls.length,
		};
	}

	it("applies an allowed edit once", async () => {
		expect(await run({ cardId: await addCard() })).toEqual({
			back: "Better",
			decisions: 1,
		});
	});

	it.each([
		["the preset asks first", { policy: { autoApply: false } }],
		["the preset only adds cards", { policy: { mode: "spawn" as const } }],
		[
			"the field is out of scope",
			{ policy: { fieldScope: "question" as const } },
		],
		[
			"only an empty answer may be filled",
			{ policy: { fieldScope: "empty-answer" as const } },
		],
		["the edit is for another card", { contextCard: "another-card" }],
		[
			"the card changed meanwhile",
			{ before: { Front: "Question", Back: "older" } },
		],
	])("leaves the card alone when %s", async (_label, options) => {
		expect(await run({ cardId: await addCard(), ...options })).toEqual({
			back: "Answer",
			decisions: 0,
		});
	});
});

describe("split and new cards that apply without asking", () => {
	const part = (name: string, input: object, output: object) => ({
		type: `tool-${name}`,
		toolCallId: name,
		state: "output-available",
		input,
		output,
	});

	async function run(options: {
		mode: PolishPolicy["mode"];
		withEdit?: boolean;
		editedQuestion?: string;
		newCards?: object[];
		notePath?: string;
	}) {
		const cardId = await addCard(`Question ${crypto.randomUUID()}`);
		plugin.app.vault = {
			getAbstractFileByPath: (path: string) =>
				Object.assign(new TFile(), { path }),
		} as never;
		const linked = vi.fn();
		plugin.flashcardManager.getFrontmatterService = () =>
			({
				getSourceNoteUid: async () => null,
				generateUid: () => "uid",
				setSourceNoteUid: linked,
			}) as never;
		const parts = [
			...(options.withEdit
				? [
						part(
							"propose_card_edit",
							{
								cardId,
								fields: [
									{ field: "Back", value: "First" },
									...(options.editedQuestion
										? [{ field: "Front", value: options.editedQuestion }]
										: []),
								],
							},
							{ before: readCardFields(plugin, cardId)?.fields },
						),
					]
				: []),
			...(options.newCards
				? [
						part(
							"propose_cards",
							{ cards: options.newCards, notePath: options.notePath },
							{ shown: options.newCards.length },
						),
					]
				: []),
		];
		const decided: string[] = [];
		await autoApplyProposals(
			plugin,
			{
				card: { id: cardId },
				note: { path: "Own.md", title: "Own" },
				preset: {
					name: "P",
					instruction: "",
					polish: {
						mode: options.mode,
						fieldScope: "all",
						autoApply: true,
						autoApplyNewCards: true,
						includeSourceNote: false,
						includeRelatedCards: false,
					},
				},
			},
			{ id: "a", role: "assistant", parts } as unknown as UIMessage,
			{},
			(callId) => decided.push(callId),
		);
		return {
			back: readCardFields(plugin, cardId)?.fields.Back,
			decided,
			linkedTo: linked.mock.calls.map(([path]) => path),
		};
	}
	const SECOND = { question: "Second?", answer: "Second" };

	it("applies a split only together with its new cards", async () => {
		const whole = await run({
			mode: "split",
			withEdit: true,
			newCards: [SECOND],
		});
		expect(whole.back).toBe("First");
		expect(whole.decided).toEqual(["propose_cards", "propose_card_edit"]);

		for (const newCards of [
			undefined,
			[{ question: " ", answer: "x" }],
			[
				{ question: "Third?", answer: "Third" },
				{ question: " ", answer: "x" },
			],
			[{ question: "Fourth?", answer: "" }],
		]) {
			const partial = await run({ mode: "split", withEdit: true, newCards });
			expect(partial.back).toBe("Answer");
			expect(partial.decided).toEqual([]);
		}
	});

	it("keeps a new card whose question the edit takes over", async () => {
		const before = plugin.cardStore?.cards.getAll().length ?? 0;
		await run({
			mode: "split",
			withEdit: true,
			editedQuestion: SECOND.question,
			newCards: [SECOND],
		});
		expect(plugin.cardStore?.cards.getAll().length).toBe(before + 2);
	});

	it("leaves a split to the user when one of its cards already exists", async () => {
		await addCard("Known?");
		const result = await run({
			mode: "split",
			withEdit: true,
			newCards: [SECOND, { question: "Known?", answer: "Another fact" }],
		});
		expect(result.back).toBe("Answer");
		expect(result.decided).toEqual([]);
	});

	it("adds cards to the preset card's note, never to one the model names", async () => {
		const own = await run({ mode: "spawn", newCards: [SECOND] });
		expect(own.linkedTo).toEqual(["Own.md"]);

		const other = await run({
			mode: "spawn",
			newCards: [SECOND],
			notePath: "Other.md",
		});
		expect(other.linkedTo).toEqual([]);
		expect(other.decided).toEqual([]);
	});
});

describe("what leaves the vault", () => {
	const NOTE = { path: "C#.md", title: "C#" };

	/** Sends two messages; the second answer calls `tool`. Returns the request bodies. */
	async function requests(
		context: ChatContext,
		tool?: { name: string; args: unknown },
	): Promise<string[]> {
		const file = Object.assign(new TFile(), {
			path: NOTE.path,
			basename: NOTE.title,
			extension: "md",
			stat: { mtime: 1 },
		});
		plugin.app.vault = {
			getAbstractFileByPath: (path: string) =>
				path === NOTE.path ? file : null,
			getMarkdownFiles: () => [file],
			cachedRead: async () => "topic NOTE_TEXT",
		} as never;
		plugin.app.metadataCache = {
			getFileCache: () => null,
			getFirstLinkpathDest: () => null,
		} as never;
		const bodies: string[] = [];
		vi.stubGlobal("activeWindow", {
			dispatchEvent: vi.fn(),
			fetch: async (_url: string, init: { body: string }) => {
				bodies.push(init.body);
				return createMockChatResponse(bodies.length === 2 ? tool : undefined);
			},
		});
		const controller = new AiChatController(plugin, async () => {});
		controller.setContext(controller.currentId, context);
		await controller.send(controller.currentId, "first");
		await controller.send(controller.currentId, "second");
		await vi.waitFor(() => expect(bodies.length).toBe(tool ? 3 : 2));
		controller.dispose();
		return bodies;
	}

	it("keeps the note home when cards are made from a selection", async () => {
		const context = { note: NOTE, selection: { text: "public" } };
		const preset = { id: "gen", name: "G", instruction: "" };
		expect((await requests({ ...context, preset })).join()).not.toContain(
			"NOTE_TEXT",
		);
		expect((await requests(context)).join()).toContain("NOTE_TEXT");
	});

	it.each([
		["read_note", { path: "C#.md" }],
		["search_notes", { query: "topic" }],
	])("%s respects a preset that does not read the note", async (name, args) => {
		const cardId = await addCard();
		const context = (includeSourceNote: boolean): ChatContext => ({
			note: NOTE,
			card: { id: cardId },
			preset: {
				name: "P",
				instruction: "",
				polish: {
					mode: "edit",
					fieldScope: "all",
					autoApply: false,
					autoApplyNewCards: false,
					includeSourceNote,
					includeRelatedCards: false,
				},
			},
		});
		const closed = await requests(context(false), { name, args });
		expect(closed.join()).not.toContain("NOTE_TEXT");
		const allowed = await requests(context(true), { name, args });
		expect(allowed.at(-1)).toContain("NOTE_TEXT");
	});
});

describe("quitting", () => {
	it("saves a running chat and leaves finished ones as they are", async () => {
		let isHanging = false;
		vi.stubGlobal("activeWindow", {
			dispatchEvent: vi.fn(),
			fetch: () =>
				isHanging ? new Promise(() => {}) : createMockChatResponse(),
		});
		const controller = new AiChatController(plugin, async () => {});
		const finished = controller.currentId;
		await controller.send(finished, "finished");
		await controller.newChat();
		const running = controller.currentId;
		isHanging = true;
		void controller.send(running, "running");
		await vi.waitFor(() =>
			expect(controller.get(running)?.chat.status).toBe("submitted"),
		);

		const save = vi.spyOn(plugin.cardStore?.aiChats ?? never(), "save");
		controller.stopAndSaveAll();
		expect(save.mock.calls.map(([chat]) => chat.id)).toEqual([running]);
		controller.dispose();
	});
});

function never(): never {
	throw new Error("store not ready");
}

describe("countPending", () => {
	it("skips edits that change nothing the preset may change", () => {
		const answer = {
			id: "a",
			role: "assistant",
			parts: [
				{
					type: "tool-propose_card_edit",
					toolCallId: "call",
					state: "output-available",
					input: { cardId: "c", fields: [{ field: "Back", value: "New" }] },
					output: { before: { Front: "Q", Back: "Old" } },
				},
			],
		} as unknown as UIMessage;
		const policy = { fieldScope: "question" } as PolishPolicy;
		expect(countPending([answer], {})).toBe(1);
		expect(countPending([answer], {}, policy)).toBe(0);
	});
});

describe("generated cards", () => {
	it("keep their own note type and extra fields, with edits from the chat", async () => {
		const cloze = ctx.noteTypes.getById(BUILTIN_CLOZE_ID);
		if (!cloze) throw new Error("no cloze type");
		const [text = "", extra = ""] = cloze.fields;
		const [picked] = pickCards(
			[
				{
					question: "{{c1::ATP}}",
					answer: "",
					note: {
						typeId: cloze.id,
						fields: { [text]: "{{c1::ATP}}", [extra]: "" },
					},
				},
			],
			[true],
			{ 0: { question: "{{c1::ATP}} is energy", answer: "from the edit" } },
		);
		if (!picked) throw new Error("not picked");

		const [id] = await addProposedCards(plugin, [picked], {});

		const card = ctx.cards.get(id ?? "");
		expect(card?.noteTypeId).toBe(cloze.id);
		expect(ctx.notes.getById(card?.noteId ?? "")?.fields).toMatchObject({
			[text]: "{{c1::ATP}} is energy",
			[extra]: "from the edit",
		});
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

	it("never throws on damaged rows, keeps them, and imports the rest", () => {
		vi.spyOn(console, "warn").mockImplementation(() => {});
		insertThread("damaged", "inbox", [newCard]);
		ctx.db.run(
			"UPDATE assistant_threads SET manifest_json = '{oops' WHERE id = 'damaged'",
		);
		insertThread("no-fields", "inbox", [{ ...newCard, fields: undefined }]);
		insertThread("unknown", "inbox", [
			{
				id: "p9",
				status: "proposed",
				type: "from_the_future",
				note: "keep me",
			},
		]);
		insertThread("good", "inbox", [newCard]);

		expect(importAssistantInbox(store())).toBe(2);

		expect(
			JSON.stringify(store().aiChats.get("inbox-unknown")?.messages),
		).toContain("keep me");
		const states = ctx.db.query<{ id: string; state: string }>(
			"SELECT id, state FROM assistant_threads WHERE state != 'archived' ORDER BY id",
		);
		expect(states.map((row) => row.id)).toEqual(["damaged", "no-fields"]);
	});
});
