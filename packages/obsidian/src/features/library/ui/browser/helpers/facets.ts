import type { CardBrowserQueryService } from "@true-recall/core/services/browser/card-browser-query.service";
import { CARD_FLAG_META, type CardFlag } from "@true-recall/core/types";

import { EMPTY_FILTER, type FilterState } from "../types";
import { STATE_NAMES } from "./card-state";

export type FacetCounts = ReturnType<CardBrowserQueryService["getFacetCounts"]>;

const TYPE_NAMES: Record<string, string> = {
	basic: "Basic",
	cloze: "Cloze",
	reversed: "Reversed",
	"image-occlusion": "Image occlusion",
};

export function cardTypeName(type: string): string {
	return TYPE_NAMES[type] ?? type;
}

export function flagName(flag: number): string {
	return CARD_FLAG_META[flag as CardFlag]?.label ?? String(flag);
}

export interface CreatorGroup {
	name: string;
	/** The stored values this group stands for. */
	values: string[];
	count: number;
}

/** Tools write their own name into `created_via`; people ask "me or AI?". */
export function creatorName(via: string): string {
	if (via === "manual") return "You";
	if (via === "anki_import") return "Anki import";
	if (via === "markdown") return "Markdown";
	if (via === "collect") return "Collected from notes";
	return "AI";
}

/** One stored value by itself: "claude_code" → "claude code". */
export function creatorValueName(via: string): string {
	const group = creatorName(via);
	return group === "AI" && via !== "ai" ? via.replace(/[_-]+/g, " ") : group;
}

export function groupCreators(counts: Record<string, number>): CreatorGroup[] {
	const groups = new Map<string, CreatorGroup>();
	for (const [via, count] of Object.entries(counts)) {
		const name = creatorName(via);
		const group = groups.get(name) ?? { name, values: [], count: 0 };
		group.values.push(via);
		group.count += count;
		groups.set(name, group);
	}
	return [...groups.values()].sort((a, b) => b.count - a.count);
}

export interface ActiveFilter {
	id: string;
	label: string;
	/** The change that lets go of this one filter. */
	without: Partial<FilterState>;
}

export const NO_FACETS: Partial<FilterState> = {
	states: EMPTY_FILTER.states,
	sourceUids: EMPTY_FILTER.sourceUids,
	cardTypes: EMPTY_FILTER.cardTypes,
	createdVia: EMPTY_FILTER.createdVia,
	flags: EMPTY_FILTER.flags,
	orphanedOnly: false,
};

/** Every filter chosen by hand, so none can hide cards unnoticed. */
export function listActiveFilters(
	filter: FilterState,
	facets: Pick<FacetCounts, "sourceNotes">,
): ActiveFilter[] {
	const noteNames = new Map(
		facets.sourceNotes.map(({ uid, name }) => [uid, name]),
	);
	const creators = groupCreators(
		Object.fromEntries(filter.createdVia.map((via) => [via, 0])),
	);
	return [
		...filter.states.map((state) => ({
			id: `state:${state}`,
			label: STATE_NAMES[state],
			without: { states: filter.states.filter((other) => other !== state) },
		})),
		...filter.flags.map((flag) => ({
			id: `flag:${flag}`,
			label: `${flagName(flag)} flag`,
			without: { flags: filter.flags.filter((other) => other !== flag) },
		})),
		...filter.sourceUids.map((uid) => ({
			id: `note:${uid}`,
			label: noteNames.get(uid) ?? uid,
			without: {
				sourceUids: filter.sourceUids.filter((other) => other !== uid),
			},
		})),
		...filter.cardTypes.map((type) => ({
			id: `type:${type}`,
			label: cardTypeName(type),
			without: {
				cardTypes: filter.cardTypes.filter((other) => other !== type),
			},
		})),
		...creators.map(({ name, values }) => ({
			id: `creator:${name}`,
			label: `Created by: ${
				values.length === 1 && values[0] ? creatorValueName(values[0]) : name
			}`,
			without: {
				createdVia: filter.createdVia.filter((via) => !values.includes(via)),
			},
		})),
		...(filter.orphanedOnly
			? [
					{
						id: "orphaned",
						label: "Without a note",
						without: { orphanedOnly: false },
					},
				]
			: []),
	];
}
