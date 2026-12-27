import { describe, expect, it } from "vitest";

import {
	EMPTY_FILTER,
	type FilterState,
} from "@true-recall/core/types/browser.types";

import {
	ALL_COLUMNS,
	fitColumns,
} from "@true-recall/obsidian/features/library/ui/browser/helpers/column-defs";
import {
	groupCreators,
	listActiveFilters,
	NO_FACETS,
} from "@true-recall/obsidian/features/library/ui/browser/helpers/facets";

const keysAt = (width: number, columns = ALL_COLUMNS) =>
	fitColumns(columns, width).map(({ key }) => key);

describe("fitColumns", () => {
	const usual = ALL_COLUMNS.filter(({ defaultVisible }) => defaultVisible);

	it("drops the last columns first and keeps the due date longest", () => {
		expect(keysAt(1000, usual)).toEqual([
			"question",
			"sourceNote",
			"due",
			"stability",
			"reps",
		]);
		expect(keysAt(600, usual)).toEqual(["question", "sourceNote", "due"]);
		expect(keysAt(420, usual)).toEqual(["question", "due"]);
		expect(keysAt(200, usual)).toEqual(["question"]);
	});

	it("always leaves something, whatever was chosen", () => {
		for (const width of [0, 300, 900]) {
			expect(keysAt(width)[0]).toBe("question");
			expect(
				keysAt(
					width,
					ALL_COLUMNS.filter(({ key }) => key === "lapses"),
				),
			).toEqual(["lapses"]);
		}
	});
});

describe("groupCreators", () => {
	it("keeps every stored value in exactly one group", () => {
		const groups = groupCreators({
			manual: 2,
			ai: 5,
			ai_polish: 1,
			claude_code: 3,
			anki_import: 4,
		});
		expect(groups.flatMap(({ values }) => values).sort()).toEqual([
			"ai",
			"ai_polish",
			"anki_import",
			"claude_code",
			"manual",
		]);
		expect(groups[0]).toMatchObject({
			values: ["ai", "ai_polish", "claude_code"],
			count: 9,
		});
	});
});

describe("listActiveFilters", () => {
	const filter: FilterState = {
		...EMPTY_FILTER,
		states: ["new", "review"],
		sourceUids: ["uid-1"],
		cardTypes: ["cloze"],
		createdVia: ["ai", "ai_polish", "manual"],
		flags: [1],
		orphanedOnly: true,
	};

	it("lists every facet, and letting all of them go shows all cards", () => {
		const active = listActiveFilters(filter, { sourceNotes: [] });
		expect(active).toHaveLength(8);
		let left: FilterState = filter;
		for (const { id } of active) {
			const item = listActiveFilters(left, { sourceNotes: [] }).find(
				(candidate) => candidate.id === id,
			);
			left = { ...left, ...item?.without };
		}
		expect(left).toEqual({ ...EMPTY_FILTER, orphanedOnly: false });
		expect({ ...filter, ...NO_FACETS }).toEqual(left);
	});
});
