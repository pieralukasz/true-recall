import { Menu } from "obsidian";

import type { StatsPeriod } from "@true-recall/core/metrics/stats/stats-period";

import { IconButton, Segments } from "@true-recall/obsidian/components";
import { showMenuAt } from "@true-recall/obsidian/utils/show-menu";

import { parseDay } from "../helpers/chart-spans";
import type { StatsFilter } from "../hooks/use-stats-filter";

const PERIODS: readonly { value: StatsPeriod; label: string }[] = [
	{ value: "1m", label: "Month" },
	{ value: "3m", label: "3 months" },
	{ value: "1y", label: "Year" },
	{ value: "all", label: "All" },
];

const PERIOD_NAMES: Record<Exclude<StatsPeriod, "all">, string> = {
	"1m": "Past month",
	"3m": "Past 3 months",
	"1y": "Past year",
};

/** What the numbers below cover: a period, and maybe only some presets. */
export function StatsHeader({
	period,
	onPeriodChange,
	firstDay,
	filter,
}: {
	period: StatsPeriod;
	onPeriodChange: (period: StatsPeriod) => void;
	firstDay: string | undefined;
	filter: StatsFilter;
}) {
	const presets = filter.presets.value;
	const scope = [
		period === "all"
			? firstDay
				? `Since ${parseDay(firstDay).toLocaleDateString("en-US", { month: "long", year: "numeric" })}`
				: "All time"
			: PERIOD_NAMES[period],
		presets && [...presets].join(", "),
		filter.showArchived.value && "with archived",
	].filter(Boolean);

	return (
		<div class="tr-page__row">
			<span class="tr-page__date">{scope.join(" · ")}</span>
			<div class="tr-page__tools">
				<IconButton
					icon="list-filter"
					ariaLabel="Filter statistics"
					class={presets || filter.showArchived.value ? "is-active" : undefined}
					onClick={(event) => openFilterMenu(event, filter)}
				/>
				<Segments
					label="Period"
					value={period}
					options={PERIODS}
					onChange={onPeriodChange}
				/>
			</div>
		</div>
	);
}

function openFilterMenu(
	event: MouseEvent | KeyboardEvent,
	filter: StatsFilter,
) {
	const { presetNames, presets, showArchived } = filter;
	const menu = new Menu();
	if (presetNames.length > 1) {
		menu.addItem((item) =>
			item
				.setTitle("All presets")
				.setChecked(presets.value === null)
				.onClick(filter.showAllPresets),
		);
		for (const name of presetNames) {
			menu.addItem((item) =>
				item
					.setTitle(name)
					.setChecked(presets.value?.has(name) ?? false)
					.onClick(() => filter.togglePreset(name)),
			);
		}
		menu.addSeparator();
	}
	menu.addItem((item) =>
		item
			.setTitle("Include archived notes")
			.setChecked(showArchived.value)
			.onClick(filter.toggleArchived),
	);
	showMenuAt(menu, event);
}
