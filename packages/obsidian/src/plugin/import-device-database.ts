import { normalizePath } from "obsidian";

import { replaceDbFile } from "@true-recall/core/persistence/sqlite/replace-db-file";

import { ObsidianPersistence } from "@true-recall/obsidian/adapters/ObsidianPersistence";
import type TrueRecallPlugin from "@true-recall/obsidian/main";

/**
 * Replace this device's database with the one at `sourcePath`, after backing
 * the current one up: even a new, empty database may have been filled by a sync
 * or by the user while the picker was open. Takes effect after a restart.
 */
export async function importDeviceDatabase(
	plugin: TrueRecallPlugin,
	deviceId: string,
	sourcePath: string,
): Promise<void> {
	await plugin.backupService?.createBackup();
	const data = await plugin.app.vault.adapter.readBinary(sourcePath);
	await replaceDbFile(
		new ObsidianPersistence(plugin.app),
		normalizePath(plugin.getDeviceDbPath(deviceId)),
		new Uint8Array(data),
		plugin.coreApp.cardStore,
	);
}
