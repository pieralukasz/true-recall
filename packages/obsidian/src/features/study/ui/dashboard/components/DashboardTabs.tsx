import { Clickable, IconButton } from "@true-recall/obsidian/components";
import { cn } from "@true-recall/obsidian/utils/cn";
import { capabilities } from "@true-recall/obsidian/utils/platform";

import type { DashboardTab } from "../types";

interface DashboardTabsProps {
	activeTab: DashboardTab;
	onTabChange: (tab: DashboardTab) => void;
	projectCount: number;
	notesCount: number;
	customCount: number;
	orphanedCount: number;
	showArchived: boolean;
	onToggleArchived: () => void;
	onCreateProject: () => void;
	onCreateCustomSession: () => void;
}

const BASE_TABS: { id: DashboardTab; label: string }[] = [
	{ id: "projects", label: "Projects" },
	{ id: "notes", label: "Notes" },
	{ id: "custom", label: "Custom" },
];

export function DashboardTabs({
	activeTab,
	onTabChange,
	projectCount,
	notesCount,
	customCount,
	orphanedCount,
	showArchived,
	onToggleArchived,
	onCreateProject,
	onCreateCustomSession,
}: DashboardTabsProps) {
	// The orphaned tab deep-links into the card browser, which does not
	// exist on mobile; hiding the tab avoids a dead end.
	const tabs =
		orphanedCount > 0 && capabilities.canUseCardBrowser()
			? [...BASE_TABS, { id: "orphaned" as DashboardTab, label: "Orphaned" }]
			: BASE_TABS;

	const counts: Record<DashboardTab, number> = {
		projects: projectCount,
		notes: notesCount,
		custom: customCount,
		orphaned: orphanedCount,
	};

	return (
		<div class="tr-library__bar">
			<div class="tr-segments" role="tablist">
				{tabs.map(({ id, label }) => (
					<Clickable
						key={id}
						role="tab"
						aria-selected={activeTab === id}
						class={cn("tr-segment", activeTab === id && "is-active")}
						onClick={() => onTabChange(id)}
					>
						{label}
						{counts[id] > 0 ? (
							<span class="tr-segment__count">
								{counts[id].toLocaleString("en-US")}
							</span>
						) : null}
					</Clickable>
				))}
			</div>

			<div class="tr-library__tools">
				{activeTab === "projects" || activeTab === "notes" ? (
					<IconButton
						icon="archive"
						ariaLabel={showArchived ? "Hide archived" : "Show archived"}
						class={showArchived ? "is-active" : undefined}
						onClick={onToggleArchived}
					/>
				) : null}
				{activeTab === "projects" ? (
					<IconButton
						icon="plus"
						ariaLabel="Create project"
						onClick={onCreateProject}
					/>
				) : null}
				{activeTab === "custom" ? (
					<IconButton
						icon="plus"
						ariaLabel="Create custom study session"
						onClick={onCreateCustomSession}
					/>
				) : null}
			</div>
		</div>
	);
}
