import { Clickable } from "@true-recall/obsidian/components";
import { cn } from "@true-recall/obsidian/utils/cn";

import type { NoteFilterMode, ProjectFilter } from "../types";

interface NoteFiltersProps {
	activeFilter: NoteFilterMode;
	onFilterChange: (filter: NoteFilterMode) => void;
	counts: Record<NoteFilterMode, number>;
	projectFilter: ProjectFilter;
	unassignedCount: number;
	onProjectFilterChange: (filter: ProjectFilter) => void;
	rModeEnabled?: boolean;
}

const DUE_FILTERS: { mode: NoteFilterMode; label: string }[] = [
	{ mode: "all", label: "All" },
	{ mode: "due", label: "Due" },
	{ mode: "new", label: "New" },
	{ mode: "learning", label: "Learn" },
	{ mode: "overdue", label: "Overdue" },
];

// R-Mode has no due date and no lateness, so "Due" and "Overdue" have no
// referent; "Worth it" is the pool of cards a review would actually help.
const R_MODE_FILTERS: { mode: NoteFilterMode; label: string }[] = [
	{ mode: "all", label: "All" },
	{ mode: "pool", label: "Worth it" },
	{ mode: "new", label: "New" },
	{ mode: "learning", label: "Learn" },
];

export function NoteFilters({
	activeFilter,
	onFilterChange,
	counts,
	projectFilter,
	unassignedCount,
	onProjectFilterChange,
	rModeEnabled = false,
}: NoteFiltersProps) {
	const filters = rModeEnabled ? R_MODE_FILTERS : DUE_FILTERS;

	return (
		<div class="ep:flex ep:flex-wrap ep:items-center ep:gap-1.5" role="tablist">
			{/* State filters */}
			{filters.map(({ mode, label }) => {
				const isActive = activeFilter === mode;
				const count = counts[mode];
				return (
					<Clickable
						key={mode}
						role="tab"
						aria-selected={isActive}
						class={cn("tr-chip tr-chip--action", isActive && "is-active")}
						onClick={() => onFilterChange(mode)}
					>
						{label}
						{count > 0 && mode !== "all" && (
							<span class="tr-segment__count">{count}</span>
						)}
					</Clickable>
				);
			})}

			{/* Divider */}
			<div class="ep:w-px ep:h-4 ep:bg-obs-border ep:self-center ep:mx-0.5" />

			{/* Unassigned chip */}
			<Clickable
				class={cn(
					"tr-chip tr-chip--action",
					projectFilter.type === "unassigned" && "is-active",
				)}
				onClick={() => {
					onProjectFilterChange(
						projectFilter.type === "unassigned"
							? { type: "none" }
							: { type: "unassigned" },
					);
				}}
			>
				Unassigned
				{unassignedCount > 0 && (
					<span class="tr-segment__count">{unassignedCount}</span>
				)}
			</Clickable>

			{/* Active project filter chip */}
			{projectFilter.type === "project" && (
				<div class="tr-chip tr-chip--action is-active">
					<span>{projectFilter.name}</span>
					<Clickable
						class="ep:text-obs-muted ep:hover:text-obs-normal ep:leading-none"
						onClick={() => onProjectFilterChange({ type: "none" })}
						aria-label="Clear project filter"
					>
						&#10005;
					</Clickable>
				</div>
			)}
		</div>
	);
}
