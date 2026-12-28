/**
 * Replacing the live database file with other bytes: a restored backup or a
 * database imported from another file.
 */
import type { IPersistence } from "../../interfaces/persistence";
import {
	getDbTmpPath,
	MIN_DB_FILE_BYTES,
	removeIfExists,
	writeDbFileAtomically,
} from "./atomic-db-file";
import { ensureFolder } from "./db-location";
import { loadDatabase } from "./loader";
import type { SqliteStoreService } from "./SqliteStoreService";
import { toExactArrayBuffer } from "./sqlite.types";

/**
 * Throw unless the bytes would load as a True Recall database. A truncated file
 * keeps a valid header, so the header alone proves nothing.
 */
export async function assertUsableDatabase(bytes: Uint8Array): Promise<void> {
	if (bytes.byteLength < MIN_DB_FILE_BYTES) {
		throw new Error(`Database file too small (${bytes.byteLength} bytes)`);
	}
	const { db } = await loadDatabase(bytes);
	try {
		const pragma = (name: string) =>
			Number(db.exec(`PRAGMA ${name}`)[0]?.values[0]?.[0] ?? 0);
		const declaredBytes = pragma("page_count") * pragma("page_size");
		if (declaredBytes !== bytes.byteLength) {
			throw new Error(
				`Database declares ${declaredBytes} bytes but has ${bytes.byteLength}`,
			);
		}
		const check = db.exec("PRAGMA quick_check(1)")[0]?.values[0]?.[0];
		if (check !== "ok") throw new Error(`Database is damaged: ${check}`);
		db.exec("SELECT count(*) FROM cards");
	} finally {
		db.close();
	}
}

/**
 * Validate `bytes`, then swap them in as the database file. `store` is the
 * store currently serving that file, if one loaded; see its swapDbFile.
 */
export async function replaceDbFile(
	persistence: IPersistence,
	dbPath: string,
	bytes: Uint8Array,
	store?: Pick<SqliteStoreService, "swapDbFile"> | null,
): Promise<void> {
	await assertUsableDatabase(bytes);
	const swap = async () => {
		await ensureFolder(persistence, dbPath.slice(0, dbPath.lastIndexOf("/")));
		// Not .tmp: startup loads a leftover .tmp as the newest save, so a failed
		// replacement would still take effect after a restart.
		const stagingPath = `${dbPath}.import`;
		try {
			await writeDbFileAtomically(
				persistence,
				dbPath,
				toExactArrayBuffer(bytes),
				stagingPath,
			);
		} catch (error) {
			await removeIfExists(persistence, stagingPath);
			throw error;
		}
		await removeIfExists(persistence, getDbTmpPath(dbPath));
	};
	await (store ? store.swapDbFile(swap) : swap());
}
