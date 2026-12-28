import { countLabel } from "@true-recall/obsidian/features/study/ui/dashboard/helpers/count-label";

import type { Activity } from "../helpers/activity-weeks";
import { ActivityGrid } from "./ActivityGrid";

/** The past year in squares, one per day. */
export function ActivitySection({ activity }: { activity: Activity }) {
	if (activity.activeDays === 0) return null;
	return (
		<section class="tr-page__section">
			<div class="tr-page__row">
				<h2 class="tr-page__heading">Activity</h2>
				<span class="tr-page__meta">
					{countLabel(activity.reviews, "review")} on{" "}
					{countLabel(activity.activeDays, "day")} this past year
				</span>
			</div>
			<ActivityGrid activity={activity} />
		</section>
	);
}
