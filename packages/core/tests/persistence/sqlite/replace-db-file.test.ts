import initSqlJs from "sql.js";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { replaceDbFile } from "../../../src/persistence/sqlite/replace-db-file";
import { MapPersistence } from "../../mocks/map-persistence.mock";
import { TestSqlJsWrapper } from "./__setup__/test-database";

// The wasm loader is unavailable in vitest; sql.js opens the same bytes.
vi.mock("../../../src/persistence/sqlite/loader", async (importOriginal) => ({
	...(await importOriginal<object>()),
	loadDatabase: async (bytes: Uint8Array) => {
		const SQL = await initSqlJs();
		return { db: new TestSqlJsWrapper(new SQL.Database(bytes)) };
	},
}));

const DB_PATH = ".true-recall/true-recall-dev00001.db";
const LIVE = new Uint8Array([1, 2, 3]);

async function exportDb(sql: string): Promise<Uint8Array> {
	const SQL = await initSqlJs();
	const db = new SQL.Database();
	db.run(sql);
	const bytes = db.export();
	db.close();
	return bytes;
}

function setup() {
	const fs = new MapPersistence();
	fs.files.set(DB_PATH, LIVE);
	const store = { swapDbFile: vi.fn((swap: () => Promise<void>) => swap()) };
	return { fs, store };
}

describe("replaceDbFile", () => {
	let valid: Uint8Array;
	beforeAll(async () => {
		valid = await exportDb("CREATE TABLE cards (id TEXT)");
	});

	it("swaps in a valid database and through the live store", async () => {
		const { fs, store } = setup();

		await replaceDbFile(fs, DB_PATH, valid, store);

		expect(fs.files.get(DB_PATH)).toEqual(valid);
		expect(fs.files.get(`${DB_PATH}.bak`)).toEqual(LIVE);
		expect(store.swapDbFile).toHaveBeenCalledOnce();
	});

	it.each([
		["truncated", () => valid.slice(0, valid.byteLength / 2)],
		["not a database", () => new Uint8Array(4096).fill(7)],
		[
			"damaged inside",
			() => valid.map((byte, index) => (index >= 4096 ? 0xff : byte)),
		],
	])("refuses a %s file and keeps the live one", async (_label, bytes) => {
		const { fs, store } = setup();

		await expect(replaceDbFile(fs, DB_PATH, bytes(), store)).rejects.toThrow();

		expect(fs.files.get(DB_PATH)).toEqual(LIVE);
		expect(store.swapDbFile).not.toHaveBeenCalled();
	});

	it("refuses a database without cards", async () => {
		const { fs, store } = setup();
		const other = await exportDb("CREATE TABLE something_else (id TEXT)");

		await expect(replaceDbFile(fs, DB_PATH, other, store)).rejects.toThrow();
		expect(fs.files.get(DB_PATH)).toEqual(LIVE);
	});

	it("leaves nothing for startup to load when the final rename fails", async () => {
		const { fs, store } = setup();
		const rename = fs.rename.bind(fs);
		vi.spyOn(fs, "rename").mockImplementation(async (from, to) => {
			if (to === DB_PATH) throw new Error("EPERM");
			return rename(from, to);
		});

		await expect(replaceDbFile(fs, DB_PATH, valid, store)).rejects.toThrow();

		expect([...fs.files.entries()]).toEqual([[`${DB_PATH}.bak`, LIVE]]);
	});

	it("drops an older unsaved .tmp that startup would prefer over the new file", async () => {
		const { fs, store } = setup();
		fs.files.set(`${DB_PATH}.tmp`, LIVE);

		await replaceDbFile(fs, DB_PATH, valid, store);

		expect(fs.files.has(`${DB_PATH}.tmp`)).toBe(false);
	});
});
