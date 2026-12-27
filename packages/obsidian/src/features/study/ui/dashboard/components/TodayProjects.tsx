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
	const largest = busy[0] ? waitingIn(busy[0]) : 1;

	return (
		<section class="tr-page__section">
			<div class="tr-page__row">
				<h2 class="tr-page__heading">Projects</h2>
				<Clickable class="tr-page__link" onClick={onShowAll}>
					All projects and notes
				</Clickable>
			</div>
			<div class="tr-page__list tr-page__bleed">
				{busy.map((project) => (
					<Clickable
						key={project.path}
						class="tr-row"
						aria-label={`Review ${project.name}`}
						onClick={() =>
							void plugin.startReview({
								mode: "project",
								projectPath: project.path,
							})
						}
					>
						<span class="tr-row__main">
							<span class="tr-row__name">{project.name}</span>
							<span class="tr-row__play" aria-hidden="true">
								<PlayIcon size={11} />
							</span>
						</span>
						<span class="tr-row__share" aria-hidden="true">
							<span
								style={{ width: `${(waitingIn(project) / largest) * 100}%` }}
							/>
						</span>
						<span class="tr-row__count">
							{waitingIn(project).toLocaleString("en-US")}
						</span>
					</Clickable>
				))}
			</div>
		</section>
	);
}
