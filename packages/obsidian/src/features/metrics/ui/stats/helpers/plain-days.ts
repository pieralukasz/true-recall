import { countLabel } from "@true-recall/obsidian/features/study/ui/dashboard/helpers/count-label";

/** A length of time in the unit a person would use. */
export function plainDays(days: number): string {
	if (days < 1) return "less than a day";
	if (days < 60) return countLabel(Math.round(days), "day");
	if (days < 730) return countLabel(Math.round(days / 30), "month");
	return countLabel(Math.round(days / 365), "year");
}
