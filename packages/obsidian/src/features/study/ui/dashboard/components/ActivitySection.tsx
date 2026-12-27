import { countLabel } from "@true-recall/obsidian/features/study/ui/dashboard/helpers/count-label";

import type { Activity } from "../helpers/activity-weeks";

/** Weeks a narrow view leaves out; the CSS hides their days. */
const HIDDEN_WHEN_NARROW = 26;

/** The past year in squares, one per day. */
export function ActivitySection({ activity }: { activity: Activity }) {
	if (activity.activeDays === 0) return null;
	return (
		<section class="tr-today__section">
			<div class="tr-today__row">
				<h2 class="tr-today__heading">Activity</h2>
				<span class="tr-today__meta">
					{countLabel(activity.reviews, "review")} on{" "}
					{countLabel(activity.activeDays, "day")} this past year
				</span>
			</div>
			<div
				class="tr-activity"
				style={{ "--weeks": Math.ceil(activity.days.length / 7) }}
			>
				<div
					class="tr-activity__grid"
					role="img"
					aria-label={`Reviews per day, ${countLabel(activity.activeDays, "active day")} in the past year`}
				>
					{activity.days.map((day) => (
						<span
							key={day.date}
							class="tr-activity__day"
							data-level={day.level}
							title={`${countLabel(day.reviews, "review")}, ${day.date}`}
						/>
					))}
				</div>
				<div class="tr-activity__months" aria-hidden="true">
					{activity.months.map(({ label, week }) => (
						<span
							key={week}
							class={week < HIDDEN_WHEN_NARROW ? "is-older" : undefined}
							style={{ "--week": week }}
						>
							{label}
						</span>
					))}
				</div>
			</div>
		</section>
	);
}
