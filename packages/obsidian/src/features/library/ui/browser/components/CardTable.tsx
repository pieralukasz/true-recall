import { useSignal } from "@preact/signals";
import type { RefObject } from "preact";
import { useCallback, useEffect, useMemo, useRef } from "preact/hooks";

import { Clickable } from "@true-recall/obsidian/components";
import { cn } from "@true-recall/obsidian/utils/cn";

import type { SelectModifiers } from "../helpers/browser-selection";
import {
	ALL_COLUMNS,
	type ColumnDef,
	fitColumns,
	gridTemplate,
} from "../helpers/column-defs";
import { shouldLoadMoreCards } from "../helpers/infinite-scroll";
import { useElementSize } from "../hooks/useElementSize";
import type { BrowserCard, SortConfig } from "../types";
import { CardRow } from "./CardRow";

const ROW_HEIGHT = 36;
const OVERSCAN = 5;
/** Before the first layout. */
const ASSUMED_HEIGHT = 600;
/** Inset of the list and of a row, on both sides. */
const ROW_INSET = 40;

interface CardTableProps {
	cards: BrowserCard[];
	totalCount: number;
	sort: SortConfig;
	onSort: (column: string) => void;
	selectedIds: ReadonlySet<string>;
	onSelect: (cardId: string, modifiers?: SelectModifiers) => void;
	onPreview: (card: BrowserCard) => void;
	previewCardId: string | null;
	visibleColumns: string[];
	scrollContainerRef: RefObject<HTMLDivElement | null>;
	hasMore: boolean;
	onReachEnd: () => void;
}

export function CardTable({
	cards,
	totalCount,
	sort,
	onSort,
	selectedIds,
	onSelect,
	onPreview,
	previewCardId,
	visibleColumns,
	scrollContainerRef,
	hasMore,
	onReachEnd,
}: CardTableProps) {
	const rootRef = useRef<HTMLDivElement>(null);
	const { width, height } = useElementSize(rootRef);
	const scrollTop = useSignal(0);
	const extendedCards = useRef<BrowserCard[] | null>(null);

	const columns = useMemo(() => {
		const chosen = ALL_COLUMNS.filter(({ key }) =>
			visibleColumns.includes(key),
		);
		return width > 0 ? fitColumns(chosen, width - ROW_INSET) : chosen;
	}, [visibleColumns, width]);
	const template = useMemo(() => gridTemplate(columns), [columns]);

	const firstRow = Math.max(
		0,
		Math.floor(Math.max(0, scrollTop.value) / ROW_HEIGHT) - OVERSCAN,
	);
	const rowsOnScreen = Math.ceil((height || ASSUMED_HEIGHT) / ROW_HEIGHT);
	const rows = cards.slice(firstRow, firstRow + rowsOnScreen + 2 * OVERSCAN);

	const loadMoreIfNeeded = useCallback(
		(element: HTMLDivElement) => {
			const { scrollTop, clientHeight, scrollHeight } = element;
			if (
				!shouldLoadMoreCards({ scrollTop, clientHeight, scrollHeight }, hasMore)
			)
				return;
			// One request per list, however many scroll events come before the next.
			if (extendedCards.current === cards) return;
			extendedCards.current = cards;
			onReachEnd();
		},
		[cards, hasMore, onReachEnd],
	);

	// A short list may not fill the view: load until it does.
	// biome-ignore lint/correctness/useExhaustiveDependencies: a taller view needs more rows
	useEffect(() => {
		if (scrollContainerRef.current)
			loadMoreIfNeeded(scrollContainerRef.current);
	}, [loadMoreIfNeeded, scrollContainerRef, height]);

	// The arrow keys can move the open card out of view.
	// biome-ignore lint/correctness/useExhaustiveDependencies: only when another card opens, not when the list changes
	useEffect(() => {
		const element = scrollContainerRef.current;
		const index = cards.findIndex(({ id }) => id === previewCardId);
		if (!element || index < 0) return;
		const top = index * ROW_HEIGHT;
		const bottom = top + ROW_HEIGHT;
		if (top < element.scrollTop) element.scrollTop = top;
		else if (bottom > element.scrollTop + element.clientHeight)
			element.scrollTop = bottom - element.clientHeight;
		// Keys act on the focused row, so it has to be the open one.
		if (element.contains(element.ownerDocument.activeElement))
			element
				.querySelector<HTMLElement>(".tr-card-row.is-open")
				?.focus({ preventScroll: true });
	}, [previewCardId]);

	return (
		<div
			ref={rootRef}
			class={cn("tr-card-table", selectedIds.size > 0 && "is-selecting")}
		>
			<div
				class="tr-card-table__head"
				style={{ gridTemplateColumns: template }}
			>
				<span />
				{columns.map((column) => (
					<ColumnHead
						key={column.key}
						column={column}
						label={
							column.key === "question"
								? `${totalCount.toLocaleString("en-US")} ${totalCount === 1 ? "card" : "cards"}`
								: column.label
						}
						sort={sort}
						onSort={onSort}
					/>
				))}
			</div>
			{/* Stays when nothing matches, so its scroll position is never stale. */}
			<div
				ref={scrollContainerRef}
				class="tr-card-table__body"
				onScroll={(event) => {
					scrollTop.value = event.currentTarget.scrollTop;
					loadMoreIfNeeded(event.currentTarget);
				}}
			>
				{cards.length === 0 ? (
					<p class="tr-card-table__empty">
						No cards match. Try a shorter search or clear a filter.
					</p>
				) : (
					<div
						class="tr-card-table__rows"
						role="listbox"
						tabIndex={-1}
						aria-label="Cards"
						aria-multiselectable="true"
						style={{ height: `${cards.length * ROW_HEIGHT}px` }}
					>
						{rows.map((card, i) => (
							<CardRow
								key={card.id}
								card={card}
								columns={columns}
								gridTemplate={template}
								top={(firstRow + i) * ROW_HEIGHT}
								selected={selectedIds.has(card.id)}
								previewing={previewCardId === card.id}
								onSelect={onSelect}
								onPreview={onPreview}
							/>
						))}
					</div>
				)}
			</div>
		</div>
	);
}

function ColumnHead({
	column,
	label,
	sort,
	onSort,
}: {
	column: ColumnDef;
	label: string;
	sort: SortConfig;
	onSort: (column: string) => void;
}) {
	const isActive = sort.column === column.sqlColumn;
	return (
		<Clickable
			disabled={!column.sortable}
			class={cn("tr-card-table__column", isActive && "is-active")}
			data-align={column.align}
			title={column.sortable ? `Sort by ${column.label.toLowerCase()}` : ""}
			onClick={() => onSort(column.sqlColumn)}
		>
			{label}
			{isActive ? (sort.direction === "asc" ? " ↑" : " ↓") : ""}
		</Clickable>
	);
}
