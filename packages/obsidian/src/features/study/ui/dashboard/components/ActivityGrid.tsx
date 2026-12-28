import type { Activity } from "../helpers/activity-weeks";
import { countLabel } from "../helpers/count-label";

/** Weeks a narrow view leaves out; the CSS hides their days. */
const HIDDEN_WHEN_NARROW = 26;

/** One square per day, one column per week. */
export function ActivityGrid({ activity }: { activity: Activity }) {
	return (
		<div
			class="tr-activity"
			style={{ "--weeks": Math.ceil(activity.days.length / 7) }}
		>
			<div
				class="tr-activity__grid"
				role="img"
				aria-label={`Reviews per day, ${countLabel(activity.activeDays, "active day")}`}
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
	);
}
