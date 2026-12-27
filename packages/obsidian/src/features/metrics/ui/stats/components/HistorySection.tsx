import { useState } from "preact/hooks";

import { IconButton } from "@true-recall/obsidian/components";
import { ActivityGrid } from "@true-recall/obsidian/features/study/ui/dashboard/components/ActivityGrid";
import { buildActivity } from "@true-recall/obsidian/features/study/ui/dashboard/helpers/activity-weeks";
import { countLabel } from "@true-recall/obsidian/features/study/ui/dashboard/helpers/count-label";

import { parseDay } from "../helpers/chart-spans";
import type { StatsData } from "../hooks/use-stats-data";

const WEEKS = 52;

/** The squares of Today, but one can go back to earlier years. */
export function HistorySection({
	data: { answers, today, longestStreak },
}: {
	data: StatsData;
}) {
	const [yearsBack, setYearsBack] = useState(0);
	const end = new Date(today);
	end.setDate(end.getDate() - yearsBack * WEEKS * 7);
	const activity = buildActivity(answers, end, WEEKS);
	const firstShown = activity.days[0]?.date ?? "";
	const hasEarlier = Object.keys(answers).some((day) => day < firstShown);
	if (activity.activeDays === 0 && !hasEarlier && yearsBack === 0) return null;

	const month = (day: Date) =>
		day.toLocaleDateString("en-US", { month: "short", year: "numeric" });

	return (
		<section class="tr-page__section">
			<div class="tr-page__row">
				<h2 class="tr-page__heading">Activity</h2>
				{hasEarlier || yearsBack > 0 ? (
					<div class="tr-page__tools">
						<IconButton
							icon="chevron-left"
							ariaLabel="Earlier"
							disabled={!hasEarlier}
							onClick={() => setYearsBack(yearsBack + 1)}
						/>
						<span class="tr-page__meta">
							{yearsBack === 0
								? "Past year"
								: `${month(parseDay(firstShown))} – ${month(end)}`}
						</span>
						<IconButton
							icon="chevron-right"
							ariaLabel="Later"
							disabled={yearsBack === 0}
							onClick={() => setYearsBack(yearsBack - 1)}
						/>
					</div>
				) : (
					<span class="tr-page__meta">Past year</span>
				)}
			</div>
			<p class="tr-page__text">
				{countLabel(activity.reviews, "review")} on{" "}
				{countLabel(activity.activeDays, "day")}. Your longest streak is{" "}
				{countLabel(longestStreak, "day")}.
			</p>
			<ActivityGrid activity={activity} />
		</section>
	);
}
