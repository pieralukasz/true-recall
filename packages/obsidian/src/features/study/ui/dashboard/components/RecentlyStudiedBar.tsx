import { useCallback } from "preact/hooks";

import { Clickable } from "@true-recall/obsidian/components";
import { usePlugin } from "@true-recall/obsidian/preact";

import type { DashboardNoteEntry } from "../types";
import { MiniDonut } from "./MiniDonut";

interface RecentlyStudiedBarProps {
	notes: DashboardNoteEntry[];
}

export function RecentlyStudiedBar({ notes }: RecentlyStudiedBarProps) {
	const plugin = usePlugin();

	const handleClick = useCallback(
		(note: DashboardNoteEntry) => {
			if (note.priority === "done" && note.path) {
				void plugin.app.workspace.openLinkText(note.name, "");
			} else {
				void plugin.startReview({ mode: "notes", noteNames: [note.name] });
			}
		},
		[plugin],
	);

	if (notes.length === 0) return null;

	return (
		<>
			<h2 class="tr-today__heading">Recently studied</h2>
			<div class="tr-library__recent">
				{notes.map((note) => (
					<Clickable
						key={note.name}
						class="tr-chip tr-chip--action"
						onClick={() => handleClick(note)}
						title={`${note.name}\n${note.due} due, ${note.newCount} new, ${note.learning} learning / ${note.total} total`}
					>
						<MiniDonut
							due={note.due}
							newCount={note.newCount}
							learning={note.learning}
							total={note.total}
						/>
						<span>{note.name}</span>
					</Clickable>
				))}
			</div>
		</>
	);
}
