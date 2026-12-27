import type { ReadonlySignal } from "@preact/signals";
import { useMemo, useState } from "preact/hooks";

import {
	pastSpans,
	type StatsPeriod,
} from "@true-recall/core/metrics/stats/stats-period";
import {
	extractFSRSSettings,
	type TrueRecallSettings,
} from "@true-recall/core/types";

import { AppNavBar } from "@true-recall/obsidian/components";
import { Q, useQuery } from "@true-recall/obsidian/data";
import { CardsSection } from "@true-recall/obsidian/features/metrics/ui/stats/components/CardsSection";
import { ForecastSection } from "@true-recall/obsidian/features/metrics/ui/stats/components/ForecastSection";
import { HistorySection } from "@true-recall/obsidian/features/metrics/ui/stats/components/HistorySection";
import { MemorySection } from "@true-recall/obsidian/features/metrics/ui/stats/components/MemorySection";
import { RecallSection } from "@true-recall/obsidian/features/metrics/ui/stats/components/RecallSection";
import { ReviewsSection } from "@true-recall/obsidian/features/metrics/ui/stats/components/ReviewsSection";
import { SchedulerSection } from "@true-recall/obsidian/features/metrics/ui/stats/components/SchedulerSection";
import { StatsHeader } from "@true-recall/obsidian/features/metrics/ui/stats/components/StatsHeader";
import { useStatsData } from "@true-recall/obsidian/features/metrics/ui/stats/hooks/use-stats-data";
import { useStatsFilter } from "@true-recall/obsidian/features/metrics/ui/stats/hooks/use-stats-filter";

/** How well you remember, what you did, what comes, and what you have. */
export function StatsApp({
	isViewVisible,
}: {
	isViewVisible: ReadonlySignal<boolean>;
}) {
	const settings = useQuery<TrueRecallSettings>(Q.SETTINGS).value;
	const [period, setPeriod] = useState<StatsPeriod>("1y");
	const filter = useStatsFilter();
	const data = useStatsData(filter, isViewVisible);
	const spans = useMemo(
		() => pastSpans(period, data.today, data.firstDay),
		[period, data],
	);

	const presets = settings.fsrsPresets.filter(
		({ name }) => filter.presets.value?.has(name) ?? true,
	);
	const [onlyPreset] = presets.length === 1 ? presets : [];
	const goal = Math.round(
		(onlyPreset ?? extractFSRSSettings(settings)).requestRetention * 100,
	);

	return (
		<div class="ep:flex ep:flex-col ep:h-full">
			<AppNavBar activeItem="stats" />
			<div class="ep:flex-1 ep:min-h-0 ep:overflow-y-auto">
				<div class="tr-page">
					<StatsHeader
						period={period}
						onPeriodChange={setPeriod}
						firstDay={data.firstDay}
						filter={filter}
					/>
					<RecallSection answers={data.answers} spans={spans} goal={goal} />
					<ReviewsSection data={data} spans={spans} />
					<ForecastSection data={data} />
					<CardsSection maturity={data.maturity} total={data.totalCards} />
					<MemorySection data={data} />
					<HistorySection data={data} />
					<SchedulerSection presets={presets} />
				</div>
			</div>
		</div>
	);
}
