import { useState } from "preact/hooks";

import {
	Clickable,
	IconButton,
	InlineCardCount,
	PlayIcon,
	RetentionDisplay,
} from "@true-recall/obsidian/components";
import { usePlugin } from "@true-recall/obsidian/preact";
import { cn } from "@true-recall/obsidian/utils/cn";
import { isMobile } from "@true-recall/obsidian/utils/platform";

import type { DashboardNoteEntry } from "../types";
import { CountColumns } from "./CountColumns";
import { RetrievabilityBar } from "./RetrievabilityBar";

interface NoteRowProps {
	note: DashboardNoteEntry;
	onNavigate: () => void;
	/** cardCount is set only in R-Mode, where the user states the session size. */
	onStudy: (cardCount?: number) => void;
	onCustomStudy?: () => void;
	onProjectClick?: (projectName: string) => void;
	onPresetClick?: (notePath: string | null) => void;
	onContextMenu?: (e: MouseEvent) => void;
	onArchive?: () => void;
	onUnarchive?: () => void;
	onRename?: () => void;
	onDetach?: () => void;
	isSelectionMode?: boolean;
	isSelected?: boolean;
	onToggleSelect?: () => void;
	onEnterSelection?: () => void;
}

export function NoteRow({
	note,
	onNavigate,
	onStudy,
	onProjectClick,
	onPresetClick,
	onContextMenu,
	isSelectionMode,
	isSelected,
	onToggleSelect,
	onEnterSelection,
}: NoteRowProps) {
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

	const startSession = () => {
		if (!hasWork) return;
		onStudy(rModeEnabled ? requestedReviews : undefined);
	};

	// New and learning cards are outside R-Mode's selection, so a session is
	// still worth starting when only they are available. Dimming the action
	// says "nothing here" without adding another number to the row.
	const hasWork = rModeEnabled
		? (wantsReviews && (note.retrievability?.pool ?? 0) > 0) ||
			note.newCount > 0 ||
			note.learning > 0
		: note.due > 0 || note.newCount > 0 || note.learning > 0;

	const presetName =
		note.presetName !== plugin.presetService.getDefaultPreset().name
			? note.presetName
			: undefined;

	const handleClick = (e: MouseEvent | KeyboardEvent) => {
		const isModifier = "metaKey" in e && (e.metaKey || e.ctrlKey);

		if (isModifier && !isSelectionMode) {
			onEnterSelection?.();
		} else if (isModifier && isSelectionMode) {
			onToggleSelect?.();
		} else if (isSelectionMode) {
			(onToggleSelect ?? onNavigate)();
		} else {
			onNavigate();
		}
	};

	return (
		<div
			role="group"
			class={cn(
				"tr-row",
				note.archived && "is-archived",
				!hasWork && "is-idle",
				isSelected && "is-selected",
			)}
			onContextMenu={isSelectionMode ? undefined : onContextMenu}
		>
			{isSelectionMode && (
				<input
					type="checkbox"
					checked={isSelected}
					aria-label={`Select ${note.name}`}
					name={`select-${note.name}`}
					class="ep:shrink-0"
					onClick={(e) => {
						e.stopPropagation();
						onToggleSelect?.();
					}}
				/>
			)}

			<Clickable
				class="tr-row__main"
				onClick={handleClick}
				stopPropagation={false}
			>
				<span
					class={cn("tr-row__name", note.archived && "tr-faux-strike")}
					title={note.name}
				>
					{note.name}
				</span>
			</Clickable>
			{!isMobile() && presetName && (
				<Clickable
					class="tr-chip tr-row__extra"
					title={`FSRS preset: ${presetName}`}
					onClick={() => onPresetClick?.(note.path)}
				>
					<span>{presetName}</span>
				</Clickable>
			)}

			{!isMobile() && note.projects.length > 0 && (
				<div
					class="tr-row__extra ep:flex ep:items-center ep:gap-1 ep:shrink-0"
					title={note.projects.join(", ")}
				>
					{note.projects.slice(0, 1).map((projectName) => (
						<Clickable
							key={projectName}
							class="tr-chip"
							onClick={() => onProjectClick?.(projectName)}
						>
							<span>{projectName}</span>
						</Clickable>
					))}
					{note.projects.length > 1 && (
						<span class="tr-row__meta">+{note.projects.length - 1}</span>
					)}
				</div>
			)}

			{rModeEnabled && <RetrievabilityBar spread={note.retrievability} />}

			{rModeEnabled ? (
				<RetentionDisplay
					newCount={note.newCount}
					learningCount={note.learning}
					learningPending={note.learningPending}
				/>
			) : (
				<CountColumns
					newCount={note.newCount}
					learningCount={note.learning}
					dueCount={note.due}
				/>
			)}

			{!isSelectionMode && (
				<>
					{rModeEnabled && (
						<InlineCardCount
							value={size}
							onChange={setSize}
							onSubmit={startSession}
							ariaLabel={`Review cards from ${note.name}`}
							available={note.retrievability?.pool ?? 0}
						/>
					)}
					<IconButton
						icon="play"
						customIcon={<PlayIcon />}
						ariaLabel={`Study ${note.name}`}
						onClick={startSession}
						size="small"
						disabled={!hasWork}
						class="tr-row__play"
					/>
				</>
			)}
		</div>
	);
}
