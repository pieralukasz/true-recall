import type { ReadonlySignal } from "@preact/signals";
import { useMemo } from "preact/hooks";
import { State } from "ts-fsrs";

import { getFilteredDistributions } from "@true-recall/core/metrics/distribution-filter";
import { buildFilteredForecast } from "@true-recall/core/metrics/forecast-filter";
import type { WorkloadForecastEntry } from "@true-recall/core/metrics/fsrs-tools/statistics/workload-forecast.calculator";
import { StreakCalculator } from "@true-recall/core/metrics/stats/calculators";
import { StatsCalculatorService } from "@true-recall/core/metrics/stats/stats-calculator.service";
import {
	buildSourceUidToPresetMap,
	getSourceUidsForPreset,
} from "@true-recall/core/metrics/stats/stats-filter.helpers";
import type {
	CardMaturityBreakdown,
	CardSchedulingMeta,
	CollectionHealthSnapshot,
	DailyAnswers,
} from "@true-recall/core/types";
import { formatLocalDate, getTodayBoundary } from "@true-recall/core/utils";

import { Q, useQuery } from "@true-recall/obsidian/data";
import type TrueRecallPlugin from "@true-recall/obsidian/main";
import { useGatedComputed, usePlugin } from "@true-recall/obsidian/preact";

import type { StatsFilter } from "./use-stats-filter";

// While the stats view is visible, card changes (every review grade) refresh
// the numbers at most this often; while hidden, not at all.
const RECOMPUTE_THROTTLE_MS = 2000;

const FORECAST_DAYS = 364;

export interface StatsData {
	/** The current study day, at its start hour. */
	today: Date;
	/** First day with an answer or a new card. */
	firstDay: string | undefined;
	answers: Readonly<Record<string, DailyAnswers | undefined>>;
	added: Readonly<Record<string, number | undefined>>;
	forecast: Readonly<Record<string, WorkloadForecastEntry | undefined>>;
	overdue: number;
	maturity: CardMaturityBreakdown;
	health: CollectionHealthSnapshot;
	distributions: ReturnType<typeof getFilteredDistributions>;
	longestStreak: number;
	totalCards: number;
}

interface CardFilter {
	archivedSourceUids: ReadonlySet<string>;
	presets: ReadonlySet<string> | null;
}

/**
 * Everything the screen shows, for the whole history at once: changing the
 * period only regroups the days, it does not count again.
 */
export function useStatsData(
	filter: StatsFilter,
	isViewVisible: ReadonlySignal<boolean>,
): StatsData {
	// Read while rendering: a choice of the user must not wait for the throttle.
	const presets = filter.presets.value;
	const showArchived = filter.showArchived.value;
	const plugin = usePlugin();
	const allMeta = useQuery<Map<string, CardSchedulingMeta>>(Q.ALL_META);
	const archivedUids = useQuery<ReadonlySet<string>>(Q.ARCHIVED_UIDS);
	const settings = useQuery(Q.SETTINGS);

	const calculator = useMemo(
		() =>
			new StatsCalculatorService(
				plugin.fsrsService,
				plugin.flashcardManager,
				plugin.sessionPersistence,
			),
		[plugin],
	);

	return useGatedComputed(
		() =>
			computeStats(plugin, calculator, [...allMeta.value.values()], {
				archivedSourceUids: showArchived
					? new Set<string>()
					: archivedUids.value,
				presets,
			}),
		() => [
			allMeta.value,
			archivedUids.value,
			settings.value,
			showArchived,
			presets,
		],
		{ isVisible: isViewVisible, throttleMs: RECOMPUTE_THROTTLE_MS },
	);
}

function computeStats(
	plugin: TrueRecallPlugin,
	calculator: StatsCalculatorService,
	allCards: CardSchedulingMeta[],
	filter: CardFilter,
): StatsData {
	const now = new Date();
	const { dayStartHour } = plugin.settings;
	const cards = filterCards(plugin, allCards, filter);
	const fsrs = cards.map((card) => card.fsrs);

	const answers = Object.fromEntries(
		plugin.cardStore.stats
			.getDailyAnswers(dayStartHour, {
				presetNames: filter.presets ? [...filter.presets] : undefined,
				excludeSourceUids: [...filter.archivedSourceUids],
			})
			.map((day) => [day.date, day]),
	);

	const added: Record<string, number> = {};
	for (const { createdAt } of fsrs) {
		if (!createdAt) continue;
		const day = formatLocalDate(
			getTodayBoundary(dayStartHour, new Date(createdAt)),
		);
		added[day] = (added[day] ?? 0) + 1;
	}

	calculator.setCardSnapshot(cards);
	return {
		today: getTodayBoundary(dayStartHour, now),
		firstDay: [...Object.keys(answers), ...Object.keys(added)].sort()[0],
		answers,
		added,
		forecast: Object.fromEntries(
			buildFilteredForecast(fsrs, FORECAST_DAYS).map((day) => [day.date, day]),
		),
		overdue: fsrs.filter(
			(card) =>
				card.state !== State.New &&
				!card.suspended &&
				!(card.buriedUntil && new Date(card.buriedUntil) > now) &&
				new Date(card.due) < now,
		).length,
		maturity: calculator.getCardMaturityBreakdown(),
		health: calculator.getCollectionHealthSnapshot(),
		distributions: getFilteredDistributions(cards),
		longestStreak: new StreakCalculator().calculate(answers, dayStartHour)
			.longest,
		totalCards: cards.length,
	};
}

function filterCards(
	plugin: TrueRecallPlugin,
	allCards: CardSchedulingMeta[],
	{ archivedSourceUids, presets }: CardFilter,
): CardSchedulingMeta[] {
	const cards =
		archivedSourceUids.size > 0
			? allCards.filter((card) => !archivedSourceUids.has(card.sourceUid ?? ""))
			: allCards;
	if (!presets) return cards;

	const presetOfNote = buildSourceUidToPresetMap(plugin.presetService, cards);
	const sourceUids = new Set(
		[...presets].flatMap((name) => [
			...getSourceUidsForPreset(name, presetOfNote),
		]),
	);
	return cards.filter((card) => sourceUids.has(card.sourceUid ?? ""));
}
