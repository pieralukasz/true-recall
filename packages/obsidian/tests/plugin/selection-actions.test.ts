import { describe, expect, it, vi } from "vitest";

import {
	createNoteFromSelection,
	generateWithPresetGlobal,
} from "@true-recall/obsidian/plugin/SelectionActions";

vi.mock(
	"@true-recall/obsidian/modals/study/CreateNoteFromSelectionModal",
	() => ({
		CreateNoteFromSelectionModal: class {
			static buildNotePath(name: string, folder: string): string {
				return folder ? `${folder}/${name}.md` : `${name}.md`;
			}
			openAndWait() {
				return Promise.resolve({
					cancelled: false,
					name: "Selection Note",
					folder: "Projects/New",
					parentProject: null,
				});
			}
		},
	}),
);

function createPlugin() {
	const start = vi.fn();
	return {
		plugin: {
			settings: {
				providerType: "openrouter",
				openRouterApiKey: "test-key",
				generateWithoutChat: false,
				lmStudioModel: "",
				lmStudioGenerationModel: "",
				lmStudioCardPolishModel: "",
				generationPresets: [
					{
						id: "basic",
						name: "Basic",
						prompt: "Generate cards",
					},
					{
						id: "custom",
						name: "My Flashcards",
						prompt: "Custom instruction",
					},
				],
			},
			app: {
				workspace: {
					getActiveFile: () => ({ path: "Notes/source.md" }),
				},
			},
			aiChat: { start },
		},
		start,
	};
}

describe("createNoteFromSelection", () => {
	it("creates the missing target folder before creating the note", async () => {
		const present = new Set<string>();
		const create = vi.fn(async (path: string) => {
			present.add(path);
			return { path, basename: "Selection Note" };
		});
		const createFolder = vi.fn(async (path: string) => {
			present.add(path);
		});
		const plugin = {
			app: {
				vault: {
					getAbstractFileByPath: (path: string) =>
						present.has(path) ? { path } : null,
					create,
					createFolder,
				},
				workspace: { openLinkText: vi.fn(async () => {}) },
			},
			flashcardManager: {
				getFrontmatterService: () => ({
					generateUid: () => "uid-1",
					setSourceNoteUid: vi.fn(async () => {}),
				}),
			},
		};

		await createNoteFromSelection(plugin as never, "selected text");

		expect(createFolder.mock.calls.map((c) => c[0])).toEqual([
			"Projects",
			"Projects/New",
		]);
		expect(create).toHaveBeenCalledWith(
			"Projects/New/Selection Note.md",
			"selected text",
		);
	});
});

describe("generateWithPresetGlobal", () => {
	const file = { path: "Notes/source.md", basename: "source", extension: "md" };

	it("opens the chat with the text and the chosen preset on the user's own key", async () => {
		const { plugin, start } = createPlugin();

		await generateWithPresetGlobal(
			plugin as never,
			"custom",
			"Whole note body",
			file as never,
		);

		expect(start).toHaveBeenCalledOnce();
		expect(start.mock.calls[0]?.[0].context).toMatchObject({
			note: { path: file.path },
			selection: { text: "Whole note body", notePath: file.path },
			preset: { id: "custom", instruction: "Custom instruction" },
		});
	});

	it("does nothing when no AI provider is configured", async () => {
		const { plugin, start } = createPlugin();
		plugin.settings.openRouterApiKey = "";

		await generateWithPresetGlobal(
			plugin as never,
			"custom",
			"Whole note body",
			file as never,
		);

		expect(start).not.toHaveBeenCalled();
	});
});
