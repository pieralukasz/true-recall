import type { ReadonlySignal, Signal } from "@preact/signals";
import { useSignal } from "@preact/signals";
import { useCallback, useEffect, useRef } from "preact/hooks";

import { AppNavBar } from "@true-recall/obsidian/components";
import { BrowserToolbar } from "@true-recall/obsidian/features/library/ui/browser/components/BrowserToolbar";
import { BulkActionsBar } from "@true-recall/obsidian/features/library/ui/browser/components/BulkActionsBar";
import { CardPreview } from "@true-recall/obsidian/features/library/ui/browser/components/CardPreview";
import { CardTable } from "@true-recall/obsidian/features/library/ui/browser/components/CardTable";
import { FilterPanel } from "@true-recall/obsidian/features/library/ui/browser/components/FilterPanel";
import { toggleListValue } from "@true-recall/obsidian/features/library/ui/browser/helpers/browser-filters";
import { DEFAULT_VISIBLE_KEYS } from "@true-recall/obsidian/features/library/ui/browser/helpers/column-defs";
import {
	listActiveFilters,
	NO_FACETS,
} from "@true-recall/obsidian/features/library/ui/browser/helpers/facets";
import { useBrowserActions } from "@true-recall/obsidian/features/library/ui/browser/hooks/useBrowserActions";
import { useBrowserSelection } from "@true-recall/obsidian/features/library/ui/browser/hooks/useBrowserSelection";
import { useCardBrowserQuery } from "@true-recall/obsidian/features/library/ui/browser/hooks/useCardBrowserQuery";
import { useElementSize } from "@true-recall/obsidian/features/library/ui/browser/hooks/useElementSize";
import { useKeyboardNav } from "@true-recall/obsidian/features/library/ui/browser/hooks/useKeyboardNav";

interface CardBrowserAppProps {
	filterSourceUid?: Signal<string | null>;
	filterOrphaned?: Signal<boolean>;
	isViewVisible: ReadonlySignal<boolean>;
}

/** Narrower than this, filters lie over the list, so they start closed. */
const ROOM_FOR_FILTERS = 900;

/**
 * Composes the card browser: toolbar, filters, table, open card and the bar
 * for selected cards. Query state, selection and card actions live in their own hooks
 * under `features/library/ui/browser/hooks`.
 */
export function CardBrowserApp({
	filterSourceUid,
	filterOrphaned,
	isViewVisible,
}: CardBrowserAppProps) {
	const query = useCardBrowserQuery({
		isViewVisible,
		filterSourceUid,
		filterOrphaned,
	});
	const selection = useBrowserSelection({
		queryService: query.queryService,
		filter: query.filter,
		result: query.result,
	});
	const actions = useBrowserActions({
		queryService: query.queryService,
		selection,
		result: query.result,
	});

	const visibleColumns = useSignal<string[]>(DEFAULT_VISIBLE_KEYS);
	const rootRef = useRef<HTMLDivElement>(null);
	const scrollContainerRef = useRef<HTMLDivElement>(null);
	const { width } = useElementSize(rootRef);
	// Until the user decides, the width does.
	const chosenFiltersOpen = useSignal<boolean | null>(null);
	const areFiltersOpen = chosenFiltersOpen.value ?? width >= ROOM_FOR_FILTERS;

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new query starts at the top of the list
	useEffect(() => {
		scrollContainerRef.current?.scrollTo({ top: 0 });
	}, [query.queryResetKey]);

	const toggleColumn = useCallback(
		(key: string) => {
			visibleColumns.value = toggleListValue(visibleColumns.value, key);
		},
		[visibleColumns],
	);

	const focusSearch = useCallback(() => {
		rootRef.current
			?.querySelector<HTMLInputElement>(".tr-browser__search input")
			?.focus();
	}, []);

	const previewCardId = actions.previewCard?.id ?? null;

	useKeyboardNav({
		rootRef,
		cards: query.result.cards,
		selectedCount: selection.selectedIds.size,
		previewCardId,
		onSelect: selection.select,
		onPreview: actions.togglePreview,
		onClosePreview: actions.closePreview,
		onClearSelection: selection.clear,
		onSelectAll: selection.selectAll,
		onFocusSearch: focusSearch,
	});

	return (
		<div ref={rootRef} class="tr-browser">
			<AppNavBar activeItem="browse" collapsible />
			<BrowserToolbar
				searchText={query.searchText}
				onSearchChange={query.setSearchText}
				getSuggestions={query.getSuggestions}
				activeFilters={listActiveFilters(query.facetFilter, query.facetCounts)}
				onFilterChange={query.updateFacetFilter}
				onClearFilters={() => query.updateFacetFilter(NO_FACETS)}
				areFiltersOpen={areFiltersOpen}
				onToggleFilters={() => {
					chosenFiltersOpen.value = !areFiltersOpen;
				}}
				visibleColumns={visibleColumns.value}
				onToggleColumn={toggleColumn}
				showArchived={query.showArchived}
				onToggleShowArchived={query.toggleShowArchived}
			/>
			<div class="tr-browser__main">
				{areFiltersOpen ? (
					<FilterPanel
						facets={query.facetCounts}
						filter={query.facetFilter}
						onChange={query.updateFacetFilter}
						orphanedCount={query.orphanedCardIds.length}
						onRemoveOrphanedCards={() => void actions.removeOrphaned()}
					/>
				) : null}
				<div class="tr-browser__list">
					<CardTable
						cards={query.result.cards}
						totalCount={query.result.totalCount}
						sort={query.sort}
						onSort={query.toggleSort}
						selectedIds={selection.selectedIds}
						onSelect={selection.select}
						onPreview={actions.togglePreview}
						previewCardId={previewCardId}
						visibleColumns={visibleColumns.value}
						scrollContainerRef={scrollContainerRef}
						hasMore={query.hasMore}
						onReachEnd={query.loadMore}
					/>
					{selection.selectedIds.size > 0 ? (
						<BulkActionsBar
							selectedCount={selection.selectedIds.size}
							selectedIds={selection.selectedIds}
							onClearSelection={selection.clear}
							onSelectAll={selection.selectAll}
							totalCount={query.result.totalCount}
							onMove={actions.moveSelected}
						/>
					) : null}
				</div>
				{actions.previewCard ? (
					<CardPreview
						card={actions.previewCard}
						onClose={actions.closePreview}
						onContentChange={(value, field) =>
							void actions.saveContent(value, field)
						}
						onMove={() => void actions.movePreviewCard()}
						onEdit={() => void actions.editPreviewCard()}
					/>
				) : null}
			</div>
		</div>
	);
}
