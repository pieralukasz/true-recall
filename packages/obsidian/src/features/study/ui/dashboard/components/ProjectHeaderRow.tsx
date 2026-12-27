import { useState } from "preact/hooks";

import {
	Clickable,
	IconButton,
	InlineCardCount,
	PlayIcon,
	RetentionDisplay,
} from "@true-recall/obsidian/components";
import { useIcon, usePlugin } from "@true-recall/obsidian/preact";
import { cn } from "@true-recall/obsidian/utils/cn";

import { countLabel } from "../helpers/count-label";
import type { DashboardProject } from "../types";
import { CountColumns } from "./CountColumns";
import { RetrievabilityBar } from "./RetrievabilityBar";

interface ProjectHeaderRowProps {
	project: DashboardProject;
	depth: number;
	isExpanded: boolean;
	isVirtual?: boolean;
	onToggle: () => void;
	/** cardCount is set only in R-Mode, where the user states the session size. */
	onStudyProject: (cardCount?: number) => void;
	onCustomStudy?: () => void;
	onNavigate?: () => void;
	onPresetClick?: (path: string | null) => void;
	onArchive?: () => void;
	onUnarchive?: () => void;
	onRename?: () => void;
	onContextMenu?: (e: MouseEvent) => void;
}

export function ProjectHeaderRow({
	project,
	depth,
	isExpanded,
	isVirtual,
	onToggle,
	onStudyProject,
	onContextMenu,
}: ProjectHeaderRowProps) {
	const plugin = usePlugin();
	const rModeEnabled = plugin.settings.rMode.enabled;
	const [size, setSize] = useState(
		String(plugin.settings.rMode.defaultSessionSize),
	);

	const parsed = Number.parseInt(size, 10);
	// An empty field states nothing and lets the default apply; a typed 0 is a
	// real request for a session of new and learning cards only.
	const requestedReviews = Number.isNaN(parsed)
		? undefined
		: Math.max(0, parsed);
	const wantsReviews = requestedReviews === undefined || requestedReviews > 0;

	// New and learning cards are outside R-Mode's selection, so a session is
	// still worth starting when only they are available. Dimming the action
	// says "nothing here" without adding another number to the row.
	const hasWork = rModeEnabled
		? (wantsReviews && (project.retrievability?.pool ?? 0) > 0) ||
			project.newCount > 0 ||
			project.learning > 0
		: project.due > 0 || project.newCount > 0 || project.learning > 0;

	const startSession = () => {
		if (!hasWork) return;
		onStudyProject(rModeEnabled ? requestedReviews : undefined);
	};

	const chevronRef = useIcon("chevron-right");
	// Every project has a preset; only a different one is worth reading.
	const presetName =
		project.presetName !== plugin.presetService.getDefaultPreset().name
			? project.presetName
			: undefined;

	return (
		<div
			role="group"
			class={cn(
				"tr-row",
				project.archived && "is-archived",
				!hasWork && "is-idle",
			)}
			style={{ paddingLeft: `calc(var(--tr-row-inset) + ${depth * 22}px)` }}
			onContextMenu={onContextMenu}
		>
			<Clickable
				class="tr-row__main"
				aria-expanded={isExpanded}
				onClick={onToggle}
				stopPropagation={false}
			>
				<span
					ref={chevronRef}
					class={cn("tr-row__chevron", isExpanded && "is-open")}
				/>
				<span
					class={cn(
						"tr-row__name",
						isVirtual && "ep:text-obs-muted",
						project.archived && "tr-faux-strike",
					)}
					title={project.name}
				>
					{project.name}
				</span>
				<span class="tr-row__meta tr-row__extra">
					{countLabel(project.totalMembers, "note")}
				</span>
				{presetName && (
					<span
						class="tr-chip tr-row__extra"
						title={`FSRS preset: ${presetName}`}
					>
						<span>{presetName}</span>
					</span>
				)}
			</Clickable>

			{rModeEnabled && <RetrievabilityBar spread={project.retrievability} />}

			{rModeEnabled ? (
				<RetentionDisplay
					newCount={project.newCount}
					learningCount={project.learning}
					learningPending={project.learningPending}
				/>
			) : (
				<CountColumns
					newCount={project.newCount}
					learningCount={project.learning}
					dueCount={project.due}
				/>
			)}

			{rModeEnabled && (
				<InlineCardCount
					value={size}
					onChange={setSize}
					onSubmit={startSession}
					ariaLabel={`Review cards from ${project.name}`}
					available={project.retrievability?.pool ?? 0}
				/>
			)}

			<IconButton
				icon="play"
				customIcon={<PlayIcon />}
				disabled={!hasWork}
				ariaLabel={`Study ${project.name}`}
				onClick={startSession}
				size="small"
				class="tr-row__play"
			/>
		</div>
	);
}

export function EmptyProjectRow({ depth }: { depth: number }) {
	return (
		<div
			class="tr-row tr-row__meta"
			style={{
				paddingLeft: `calc(var(--tr-row-inset) + ${(depth + 1) * 22}px)`,
			}}
		>
			No member notes
		</div>
	);
}
