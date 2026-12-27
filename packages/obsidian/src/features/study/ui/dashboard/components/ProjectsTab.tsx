import type { Signal } from "@preact/signals";
import type { RefObject } from "preact";

import type { DashboardProject } from "../types";
import { CountColumnsHeader } from "./CountColumns";
import { ProjectTree } from "./ProjectTree";
import { SelectionBar } from "./SelectionBar";
import { useProjectsTabModel } from "./useProjectsTabModel";

interface ProjectsTabProps {
	projects: DashboardProject[];
	searchQuery: string;
	scrollContainerRef: RefObject<HTMLDivElement | null>;
	scrollTop: Signal<number>;
	onStudyNote: (
		noteName: string,
		projectPath?: string,
		cardCount?: number,
	) => void;
	onPresetClick?: (path: string | null) => void;
}

export function ProjectsTab(props: ProjectsTabProps) {
	const model = useProjectsTabModel(props);
	const { projects, onStudyNote, onPresetClick } = props;
	const { plugin, flatItems, selection, bulk } = model;
	const { isSelecting, selectedCount, selectAll, exitSelection } = selection;
	const {
		handleCreateProjectFromSelected,
		handleAssignToProject,
		handleArchiveSelected,
		handleStudySelected,
	} = bulk;
	if (flatItems.length === 0) {
		return (
			<div class="tr-library__empty">
				{projects.length === 0
					? "No projects found. Organize notes in folders or add include: folder to a note's frontmatter."
					: "No matching projects."}
			</div>
		);
	}

	return (
		<div class="tr-today__bleed">
			{isSelecting ? null : (
				<CountColumnsHeader rMode={plugin.settings.rMode.enabled} />
			)}
			{isSelecting && (
				<SelectionBar
					selectedCount={selectedCount}
					onSelectAll={selectAll}
					onCreateProject={() => void handleCreateProjectFromSelected()}
					onAssignToProject={() => void handleAssignToProject()}
					onArchive={() => void handleArchiveSelected()}
					onStudy={handleStudySelected}
					onCancel={exitSelection}
				/>
			)}

			<ProjectTree
				model={model}
				onStudyNote={onStudyNote}
				onPresetClick={onPresetClick}
			/>
		</div>
	);
}
