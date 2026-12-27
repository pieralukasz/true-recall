import { UNASSIGNED_PATH } from "@true-recall/core/constants";

import { Clickable } from "@true-recall/obsidian/components";
import { PlayIcon } from "@true-recall/obsidian/components/icons/PlayIcon";
import { usePlugin } from "@true-recall/obsidian/preact";

import type { DashboardProject } from "../types";

const VISIBLE_PROJECTS = 5;

function waitingIn(project: DashboardProject): number {
	return project.due + project.learning + project.newCount;
}

/** Projects with something to review, the largest first. */
export function TodayProjects({
	projects,
	onShowAll,
}: {
	projects: DashboardProject[];
	onShowAll: () => void;
}) {
	const plugin = usePlugin();
	const busy = projects
		.filter(
			(project) => project.path !== UNASSIGNED_PATH && waitingIn(project) > 0,
		)
		.sort((a, b) => waitingIn(b) - waitingIn(a))
		.slice(0, VISIBLE_PROJECTS);

	return (
		<section class="tr-today__section">
			<h2 class="tr-today__heading">Projects</h2>
			<div class="tr-today__list">
				{busy.map((project) => (
					<Clickable
						key={project.path}
						class="tr-today__project"
						aria-label={`Review ${project.name}`}
						onClick={() =>
							void plugin.startReview({
								mode: "project",
								projectPath: project.path,
							})
						}
					>
						<span class="tr-today__project-name">{project.name}</span>
						<span class="tr-today__project-count">
							{waitingIn(project).toLocaleString("en-US")}
						</span>
						<span class="tr-today__project-play" aria-hidden="true">
							<PlayIcon size={12} />
						</span>
					</Clickable>
				))}
				<Clickable class="tr-today__project" onClick={onShowAll}>
					<span class="tr-today__project-name tr-today__muted">
						All projects and notes
					</span>
				</Clickable>
			</div>
		</section>
	);
}
