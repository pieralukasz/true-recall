import type { ComponentChildren } from "preact";
import { useMemo, useState } from "preact/hooks";

import { CARD_FLAG_META, type CardFlag } from "@true-recall/core/types";

import { Clickable, SearchInput } from "@true-recall/obsidian/components";
import { cn } from "@true-recall/obsidian/utils/cn";

import { toggleListValue } from "../helpers/browser-filters";
import { CARD_STATES, STATE_NAMES } from "../helpers/card-state";
import {
	type CreatorGroup,
	cardTypeName,
	creatorName,
	creatorValueName,
	type FacetCounts,
	flagName,
	groupCreators,
} from "../helpers/facets";
import type { FilterState } from "../types";
import { StateMark } from "./StateMark";

const NOTES_SHOWN = 8;
const NOTES_PER_PAGE = 50;

interface FilterPanelProps {
	facets: FacetCounts;
	filter: FilterState;
	onChange: (partial: Partial<FilterState>) => void;
	orphanedCount: number;
	onRemoveOrphanedCards: () => void;
}

/** Values to narrow the list by, each with the number of its cards. */
export function FilterPanel({
	facets,
	filter,
	onChange,
	orphanedCount,
	onRemoveOrphanedCards,
}: FilterPanelProps) {
	const states = CARD_STATES.filter(
		(state) => facets.states[state] || filter.states.includes(state),
	);
	const flags = Object.keys(facets.flags).map(Number);
	const types = Object.entries(facets.cardTypes) as [
		FilterState["cardTypes"][number],
		number,
	][];
	const creators = groupCreators(facets.createdVia);

	return (
		<div class="tr-filters">
			<Group title="State">
				{states.map((state) => (
					<Option
						key={state}
						label={STATE_NAMES[state]}
						count={facets.states[state] ?? 0}
						mark={<StateMark state={state} />}
						isActive={filter.states.includes(state)}
						onClick={() =>
							onChange({ states: toggleListValue(filter.states, state) })
						}
					/>
				))}
			</Group>
			{flags.length > 0 ? (
				<Group title="Flag">
					{flags.map((flag) => (
						<Option
							key={flag}
							label={flagName(flag)}
							count={facets.flags[flag] ?? 0}
							mark={
								<span
									class="tr-flag"
									style={{
										backgroundColor: CARD_FLAG_META[flag as CardFlag]?.color,
									}}
								/>
							}
							isActive={filter.flags.includes(flag)}
							onClick={() =>
								onChange({ flags: toggleListValue(filter.flags, flag) })
							}
						/>
					))}
				</Group>
			) : null}
			<NotesGroup
				notes={facets.sourceNotes}
				selected={filter.sourceUids}
				onChange={(sourceUids) => onChange({ sourceUids })}
			/>
			{orphanedCount > 0 ? (
				<Group title="Without a note">
					<Option
						label="Show them"
						count={orphanedCount}
						isActive={Boolean(filter.orphanedOnly)}
						onClick={() => onChange({ orphanedOnly: !filter.orphanedOnly })}
					/>
					<Clickable
						class="tr-filters__option is-danger"
						onClick={onRemoveOrphanedCards}
					>
						<span class="tr-filters__label">Delete them…</span>
					</Clickable>
				</Group>
			) : null}
			{types.length > 1 ? (
				<Group title="Type">
					{types.map(([type, count]) => (
						<Option
							key={type}
							label={cardTypeName(type)}
							count={count}
							isActive={filter.cardTypes.includes(type)}
							onClick={() =>
								onChange({ cardTypes: toggleListValue(filter.cardTypes, type) })
							}
						/>
					))}
				</Group>
			) : null}
			{Object.keys(facets.createdVia).length > 1 ? (
				<Group title="Created by">
					{creators.map((creator) => (
						<CreatorOptions
							key={creator.name}
							creator={creator}
							counts={facets.createdVia}
							selected={filter.createdVia}
							onChange={(createdVia) => onChange({ createdVia })}
						/>
					))}
				</Group>
			) : null}
		</div>
	);
}

/** A group such as AI, and once it is chosen, the single tools in it. */
function CreatorOptions({
	creator: { name, values, count },
	counts,
	selected,
	onChange,
}: {
	creator: CreatorGroup;
	counts: Record<string, number>;
	selected: readonly string[];
	onChange: (createdVia: string[]) => void;
}) {
	const isActive = values.some((via) => selected.includes(via));
	// By name, so a tool whose cards are hidden now is let go of as well.
	const others = selected.filter((via) => creatorName(via) !== name);
	return (
		<>
			<Option
				label={name}
				count={count}
				isActive={isActive}
				onClick={() => onChange(isActive ? others : [...others, ...values])}
			/>
			{isActive && values.length > 1 ? (
				<div class="tr-filters__nested">
					{values.map((via) => (
						<Option
							key={via}
							label={creatorValueName(via)}
							count={counts[via] ?? 0}
							isActive={selected.includes(via)}
							onClick={() => onChange(toggleListValue(selected, via))}
						/>
					))}
				</div>
			) : null}
		</>
	);
}

/** The largest notes first; the search reaches the rest. */
function NotesGroup({
	notes,
	selected,
	onChange,
}: {
	notes: FacetCounts["sourceNotes"];
	selected: readonly string[];
	onChange: (sourceUids: string[]) => void;
}) {
	const [query, setQuery] = useState("");
	const [limit, setLimit] = useState(NOTES_SHOWN);
	const found = useMemo(() => {
		const text = query.trim().toLowerCase();
		return notes
			.filter(({ name }) => name.toLowerCase().includes(text))
			.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
	}, [notes, query]);
	if (notes.length === 0) return null;
	const hidden = found.length - limit;

	return (
		<Group title="Note">
			{notes.length > NOTES_SHOWN ? (
				<SearchInput
					class="tr-filters__search"
					placeholder="Find a note"
					value={query}
					onChange={(value) => {
						setQuery(value);
						setLimit(NOTES_SHOWN);
					}}
				/>
			) : null}
			{found.slice(0, limit).map(({ uid, name, count }) => (
				<Option
					key={uid}
					label={name}
					count={count}
					isActive={selected.includes(uid)}
					onClick={() => onChange(toggleListValue(selected, uid))}
				/>
			))}
			{found.length === 0 ? (
				<p class="tr-filters__empty">No note with this name</p>
			) : null}
			{hidden > 0 ? (
				<Clickable
					class="tr-filters__option is-quiet"
					onClick={() => setLimit(limit + NOTES_PER_PAGE)}
				>
					<span class="tr-filters__label">
						{hidden.toLocaleString("en-US")} more
					</span>
				</Clickable>
			) : null}
		</Group>
	);
}

function Group({
	title,
	children,
}: {
	title: string;
	children: ComponentChildren;
}) {
	return (
		<section class="tr-filters__group" aria-label={title}>
			<h3>{title}</h3>
			{children}
		</section>
	);
}

function Option({
	label,
	count,
	mark,
	isActive,
	onClick,
}: {
	label: string;
	count: number;
	mark?: ComponentChildren;
	isActive: boolean;
	onClick: () => void;
}) {
	return (
		<Clickable
			class={cn("tr-filters__option", isActive && "is-active")}
			aria-pressed={isActive}
			title={label}
			onClick={onClick}
		>
			{mark}
			<span class="tr-filters__label">{label}</span>
			<span class="tr-filters__count">{count.toLocaleString("en-US")}</span>
		</Clickable>
	);
}
