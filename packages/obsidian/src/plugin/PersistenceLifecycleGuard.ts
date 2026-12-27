import type { Plugin } from "obsidian";

import type { SqliteStoreService } from "@true-recall/core/persistence/sqlite";

/**
 * Flushes the in-memory SQLite database to disk the moment the app goes to
 * the background. On mobile the OS freezes timers on `hidden` and may kill
 * the process without firing unload hooks, so waiting for the debounced
 * flush would lose the most recent reviews. Flushes are serialized inside
 * SqliteStoreService, so overlapping triggers are safe.
 *
 * On desktop, Obsidian waits for the tasks of its `quit` event. The hooks
 * above cannot make it wait, so a review graded just before quitting was lost.
 */
export class PersistenceLifecycleGuard {
	constructor(
		private readonly getStore: () => SqliteStoreService | null,
		/** Writes what still lives outside the database, such as open chats. */
		private readonly beforeQuit: () => void,
	) {}

	register(plugin: Plugin): void {
		plugin.registerDomEvent(activeDocument, "visibilitychange", () => {
			if (activeDocument.visibilityState === "hidden") void this.flush();
		});
		// pagehide is the last reliable signal on iOS before suspension.
		plugin.registerDomEvent(window, "pagehide", () => void this.flush());
		plugin.registerEvent(
			plugin.app.workspace.on("quit", (tasks) => {
				this.beforeQuit();
				tasks.addPromise(this.flush());
			}),
		);
	}

	private async flush(): Promise<void> {
		await this.getStore()?.saveNow({ bestEffort: true });
	}
}
