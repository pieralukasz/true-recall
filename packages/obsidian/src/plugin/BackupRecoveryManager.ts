import { type App, normalizePath } from "obsidian";

import type { BackgroundBackupManager } from "@true-recall/core/persistence/backup/background-backup.service";
import type { BackupService } from "@true-recall/core/persistence/backup/backup.service";
import type { SqliteStoreService } from "@true-recall/core/persistence/sqlite";
import { writeDbFileAtomically } from "@true-recall/core/persistence/sqlite/atomic-db-file";
import {
	decodeBackupToSqliteBytes,
	isSupportedBackupPath,
	sortBackupPathsNewest,
	toExactBackupBuffer,
} from "@true-recall/core/persistence/sqlite/recovery.utils";
import { assertUsableDatabase } from "@true-recall/core/persistence/sqlite/replace-db-file";
import {
	getBackupFolderPath,
	getLegacyBackupFolderPath,
} from "@true-recall/core/persistence/sqlite/sqlite.types";

import { ObsidianPersistence } from "@true-recall/obsidian/adapters/ObsidianPersistence";
import { RestoreBackupModal } from "@true-recall/obsidian/modals/integration/RestoreBackupModal";
import { reportError } from "@true-recall/obsidian/services/errors";
import {
	NOTIFICATION_DURATION,
	notify,
} from "@true-recall/obsidian/services/notification.service";

export class BackupRecoveryManager {
	lastAutoRecoveryBackupPath: string | null = null;
	lastAutoRecoveryAt: number | null = null;
	lastStartupSnapshotPath: string | null = null;

	constructor(
		private app: App,
		private getBackupService: () => BackupService | null,
		private getBackgroundBackupManager: () => BackgroundBackupManager | null,
		private getCardStore: () => SqliteStoreService | undefined,
		private getDeviceDbPath: (deviceId: string) => string,
	) {}

	async tryAutoRecoverFromBackup(deviceId: string): Promise<boolean> {
		// New backups live in the .nosync folder; older archives may still sit
		// in the legacy folder, so recovery scans both.
		const backupFolders = [
			normalizePath(getBackupFolderPath(deviceId)),
			normalizePath(getLegacyBackupFolderPath(deviceId)),
		];
		const dbPath = normalizePath(this.getDeviceDbPath(deviceId));

		try {
			const candidateFiles: string[] = [];
			for (const backupFolder of backupFolders) {
				const folderExists = await this.app.vault.adapter.exists(backupFolder);
				if (!folderExists) continue;
				const listing = await this.app.vault.adapter.list(backupFolder);
				candidateFiles.push(...listing.files);
			}
			if (candidateFiles.length === 0) return false;

			const backupFiles = sortBackupPathsNewest(
				candidateFiles.filter((f) => isSupportedBackupPath(f)),
			);

			for (const backupPath of backupFiles) {
				try {
					const stat = await this.app.vault.adapter.stat(backupPath);
					if (!stat || stat.size < 16) continue;

					const rawData = await this.app.vault.adapter.readBinary(backupPath);
					const sqliteBytes = decodeBackupToSqliteBytes(backupPath, rawData);
					if (!sqliteBytes) continue;
					await assertUsableDatabase(sqliteBytes);

					// Only while the broken file is still in place: on a retry with an
					// older backup, .corrupted already holds the user's original.
					if (await this.app.vault.adapter.exists(dbPath)) {
						const corruptedPath = `${dbPath}.corrupted`;
						if (await this.app.vault.adapter.exists(corruptedPath)) {
							await this.app.vault.adapter.remove(corruptedPath);
						}
						await this.app.vault.adapter.rename(dbPath, corruptedPath);
					}
					// Atomic swap: an interrupted recovery write must not leave a
					// truncated live database behind.
					await writeDbFileAtomically(
						new ObsidianPersistence(this.app),
						dbPath,
						toExactBackupBuffer(sqliteBytes),
					);

					const backupName = backupPath.split("/").pop() || "";
					this.lastAutoRecoveryBackupPath = backupPath;
					this.lastAutoRecoveryAt = Date.now();
					console.debug(
						`[True Recall] Auto-recovered from backup: ${backupName}`,
					);
					notify().success(
						`Database restored from backup after corruption detection: ${backupName}`,
						NOTIFICATION_DURATION.PERSIST,
					);
					return true;
				} catch {
					console.warn(
						`[True Recall] Backup file unreadable, skipping: ${backupPath}`,
					);
				}
			}
		} catch (error) {
			reportError(error, { origin: "backup-auto-recovery" });
		}

		return false;
	}

	async runAutoBackup(): Promise<void> {
		const manager = this.getBackgroundBackupManager();
		if (!manager) return;

		try {
			const created = await manager.triggerBackup(true);
			const status = manager.getStatus();
			this.lastStartupSnapshotPath = status.sessionStartBackupPath;
			if (created) {
				notify().info(
					"Startup snapshot created. This does not restore or overwrite your current database.",
				);
			}
		} catch (error) {
			reportError(error, { origin: "backup-auto-create" });
		}
	}

	async createManualBackup(): Promise<void> {
		const manager = this.getBackgroundBackupManager();
		if (!manager) {
			notify().error("Backup service not available");
			return;
		}

		try {
			const created = await manager.triggerBackup(true);
			if (created) {
				notify().success("Backup created");
			} else {
				notify().info("No changes to backup");
			}
		} catch (error) {
			notify().operationFailed("create the backup", error);
		}
	}

	async openRestoreBackupModal(): Promise<void> {
		const backupService = this.getBackupService();
		if (!backupService) {
			notify().error("Backup service not available");
			return;
		}

		const backups = await backupService.listBackups();
		if (backups.length === 0) {
			notify().info("No backups available");
			return;
		}

		const modal = new RestoreBackupModal(this.app, {
			backups,
			backupService,
			sessionStartBackupPath:
				this.getBackgroundBackupManager()?.getStatus().sessionStartBackupPath ??
				null,
		});

		await modal.openAndWait();
	}

	getStorageDiagnostics(): {
		activeDatabasePath: string | null;
		saveTimerActive: boolean;
		flushInProgress: boolean;
		isDirty: boolean;
		lastFlushStartedAt: number | null;
		lastFlushSucceededAt: number | null;
		lastFlushFailedAt: number | null;
		lastFlushError: string | null;
		startupSnapshotPath: string | null;
		lastAutoRecoveryPath: string | null;
		lastAutoRecoveryAt: number | null;
	} {
		const storeDebug = this.getCardStore()?.getPersistenceDebugInfo();
		return {
			activeDatabasePath: storeDebug?.dbPath ?? null,
			saveTimerActive: storeDebug?.saveTimerActive ?? false,
			flushInProgress: storeDebug?.flushInProgress ?? false,
			isDirty: storeDebug?.isDirty ?? false,
			lastFlushStartedAt: storeDebug?.lastFlushStartedAt ?? null,
			lastFlushSucceededAt: storeDebug?.lastFlushSucceededAt ?? null,
			lastFlushFailedAt: storeDebug?.lastFlushFailedAt ?? null,
			lastFlushError: storeDebug?.lastFlushError ?? null,
			startupSnapshotPath:
				this.lastStartupSnapshotPath ??
				this.getBackgroundBackupManager()?.getStatus().sessionStartBackupPath ??
				null,
			lastAutoRecoveryPath: this.lastAutoRecoveryBackupPath,
			lastAutoRecoveryAt: this.lastAutoRecoveryAt,
		};
	}
}
