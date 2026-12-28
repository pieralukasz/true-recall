import { Menu } from "obsidian";

import { Clickable, IconButton } from "@true-recall/obsidian/components";
import { SearchCombobox } from "@true-recall/obsidian/components/SearchCombobox";
import type { SuggestionProvider } from "@true-recall/obsidian/helpers/search-suggestions.types";
import { useIcon } from "@true-recall/obsidian/preact";
import { cn } from "@true-recall/obsidian/utils/cn";
import { showMenuAt } from "@true-recall/obsidian/utils/show-menu";

import { ALL_COLUMNS } from "../helpers/column-defs";
import type { ActiveFilter } from "../helpers/facets";
import type { FilterState } from "../types";

interface BrowserToolbarProps {
	searchText: string;
	onSearchChange: (value: string) => void;
	getSuggestions: SuggestionProvider;
	activeFilters: ActiveFilter[];
	onFilterChange: (partial: Partial<FilterState>) => void;
	onClearFilters: () => void;
	areFiltersOpen: boolean;
	onToggleFilters: () => void;
	visibleColumns: string[];
	onToggleColumn: (key: string) => void;
	showArchived: boolean;
	onToggleShowArchived: () => void;
}

export function BrowserToolbar({
	searchText,
	onSearchChange,
	getSuggestions,
	activeFilters,
	onFilterChange,
	onClearFilters,
	areFiltersOpen,
	onToggleFilters,
	visibleColumns,
	onToggleColumn,
	showArchived,
	onToggleShowArchived,
}: BrowserToolbarProps) {
	const filterIconRef = useIcon("list-filter");
	const viewIconRef = useIcon("sliders-horizontal");

	const openViewMenu = (event: MouseEvent | KeyboardEvent) => {
		const menu = new Menu();
		for (const { key, label } of ALL_COLUMNS) {
			// Without the question a row says nothing.
			if (key === "question") continue;
			menu.addItem((item) =>
				item
					.setTitle(label)
					.setChecked(visibleColumns.includes(key))
					.onClick(() => onToggleColumn(key)),
			);
		}
		menu.addSeparator();
		menu.addItem((item) =>
			item
				.setTitle("Show archived notes")
				.setChecked(showArchived)
				.onClick(onToggleShowArchived),
		);
		showMenuAt(menu, event);
	};

	return (
		<div class="tr-browser__toolbar">
			<div class="tr-browser__bar">
				<Clickable
					class={cn("tr-browser__button", areFiltersOpen && "is-active")}
					aria-label="Filters"
					aria-expanded={areFiltersOpen}
					onClick={onToggleFilters}
				>
					<span ref={filterIconRef} />
					<span class="tr-browser__button-label">Filter</span>
					{activeFilters.length > 0 ? (
						<span class="tr-browser__badge">{activeFilters.length}</span>
					) : null}
				</Clickable>
				<SearchCombobox
					value={searchText}
					placeholder="Search cards, or try is:new"
					ariaLabel="Search cards"
					onChange={onSearchChange}
					getSuggestions={getSuggestions}
					class="tr-browser__search"
				/>
				<Clickable
					class="tr-browser__button"
					aria-label="Columns and archived notes"
					onClick={openViewMenu}
				>
					<span ref={viewIconRef} />
					<span class="tr-browser__button-label">View</span>
				</Clickable>
			</div>
			{activeFilters.length > 0 ? (
				<div class="tr-browser__active">
					{activeFilters.map(({ id, label, without }) => (
						<span key={id} class="tr-chip">
							<span title={label}>{label}</span>
							<IconButton
								icon="x"
								size="small"
								ariaLabel={`Remove filter ${label}`}
								onClick={() => onFilterChange(without)}
							/>
						</span>
					))}
					<Clickable class="tr-page__link" onClick={onClearFilters}>
						Clear
					</Clickable>
				</div>
			) : null}
		</div>
	);
}
