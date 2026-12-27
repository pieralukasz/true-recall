import { parseSearchQuery } from "@true-recall/core/helpers/search-parser";

import type { FilterState, SortConfig } from "../types";

export interface BrowserFilterInputs {
	/** Raw text from the search box, parsed with the browser search grammar. */
	searchText: string;
	/** Facets chosen in the filter panel (and external "show cards of" requests). */
	facetFilter: FilterState;
	showArchived: boolean;
}

/**
 * Merge the search box and the chosen facets into the single
 * filter the query service runs. Values of one facet are concatenated, so the
 * query builder matches any of them (IN / OR); different facets narrow each
 * other (AND).
 */
export function combineBrowserFilters({
	searchText,
	facetFilter,
	showArchived,
}: BrowserFilterInputs): FilterState {
	const parsed = parseSearchQuery(searchText);
	return {
		...parsed,
		states: [...parsed.states, ...facetFilter.states],
		sourceUids: [...parsed.sourceUids, ...facetFilter.sourceUids],
		cardTypes: [...parsed.cardTypes, ...facetFilter.cardTypes],
		createdVia: [...parsed.createdVia, ...facetFilter.createdVia],
		negatedStates: [...parsed.negatedStates, ...facetFilter.negatedStates],
		flags: [...parsed.flags, ...facetFilter.flags],
		showArchived,
		orphanedOnly: parsed.orphanedOnly || facetFilter.orphanedOnly,
	};
}

/** Clicking the active column flips direction; a new column starts ascending. */
export function nextSortConfig(
	current: SortConfig,
	column: string,
): SortConfig {
	if (current.column !== column) return { column, direction: "asc" };
	return {
		column,
		direction: current.direction === "asc" ? "desc" : "asc",
	};
}

export function toggleListValue<T>(list: readonly T[], value: T): T[] {
	return list.includes(value)
		? list.filter((item) => item !== value)
		: [...list, value];
}
