import type { Plugin } from "obsidian";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SqliteStoreService } from "@true-recall/core/persistence/sqlite";

import { PersistenceLifecycleGuard } from "@true-recall/obsidian/plugin/PersistenceLifecycleGuard";

type Handler = (event?: unknown) => void;

function createFakePlugin() {
	const handlers = new Map<string, Handler[]>();
	const plugin = {
		registerDomEvent: vi.fn(
			(_target: unknown, type: string, handler: Handler) => {
				const list = handlers.get(type) ?? [];
				list.push(handler);
				handlers.set(type, list);
			},
		),
		registerEvent: vi.fn(),
		app: {
			workspace: {
				on: (type: string, handler: Handler) => handlers.set(type, [handler]),
			},
		},
	};
	const fire = (type: string, event?: unknown) => {
		for (const handler of handlers.get(type) ?? []) handler(event);
	};
	return { plugin: plugin as unknown as Plugin, fire };
}

describe("PersistenceLifecycleGuard", () => {
	let saveNow: ReturnType<typeof vi.fn>;
	let store: SqliteStoreService;
	let beforeQuit: ReturnType<typeof vi.fn<() => void>>;

	beforeEach(() => {
		saveNow = vi.fn(async () => true);
		beforeQuit = vi.fn();
		store = { saveNow } as unknown as SqliteStoreService;
		(globalThis as { activeDocument?: unknown }).activeDocument = {
			visibilityState: "hidden",
		};
	});

	it("flushes with bestEffort when the document becomes hidden", () => {
		const { plugin, fire } = createFakePlugin();
		new PersistenceLifecycleGuard(() => store, beforeQuit).register(plugin);

		fire("visibilitychange");
		expect(saveNow).toHaveBeenCalledWith({ bestEffort: true });
	});

	it("does not flush on visibilitychange to visible", () => {
		(globalThis as { activeDocument?: unknown }).activeDocument = {
			visibilityState: "visible",
		};
		const { plugin, fire } = createFakePlugin();
		new PersistenceLifecycleGuard(() => store, beforeQuit).register(plugin);

		fire("visibilitychange");
		expect(saveNow).not.toHaveBeenCalled();
	});

	it("flushes on pagehide", () => {
		const { plugin, fire } = createFakePlugin();
		new PersistenceLifecycleGuard(() => store, beforeQuit).register(plugin);

		fire("pagehide");
		expect(saveNow).toHaveBeenCalledTimes(1);
	});

	it("makes Obsidian wait for the save before it quits", async () => {
		let finishSave = () => {};
		saveNow.mockReturnValue(
			new Promise<void>((resolve) => {
				finishSave = resolve;
			}),
		);
		const { plugin, fire } = createFakePlugin();
		new PersistenceLifecycleGuard(() => store, beforeQuit).register(plugin);

		const tasks: Promise<unknown>[] = [];
		fire("quit", { addPromise: (task: Promise<unknown>) => tasks.push(task) });
		let hasQuit = false;
		const quit = Promise.all(tasks).then(() => {
			hasQuit = true;
		});
		await new Promise((resolve) => setTimeout(resolve));
		expect(hasQuit).toBe(false);
		finishSave();
		await quit;
		// Open chats reach the database before the save that quitting waits for.
		expect(beforeQuit.mock.invocationCallOrder[0]).toBeLessThan(
			saveNow.mock.invocationCallOrder[0] ?? 0,
		);
	});

	it("is a no-op when the store is not ready", () => {
		const { plugin, fire } = createFakePlugin();
		new PersistenceLifecycleGuard(() => null, beforeQuit).register(plugin);

		expect(() => fire("pagehide")).not.toThrow();
	});
});
