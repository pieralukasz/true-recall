import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";

import type { DaySpan } from "@true-recall/core/metrics/stats/stats-period";

import { spanTitle } from "../helpers/chart-spans";
import { ChartAxis, ChartTooltip } from "./ChartParts";

/** One hue from strong to soft; red only for forgotten cards. */
export type BarTone = "strong" | "medium" | "soft" | "bad";

export interface BarSeries {
	label: string;
	tone: BarTone;
	/** One value per span. */
	values: number[];
}

/** Room above the highest bar for its number. */
const TALLEST = 88;
/** Thinner parts of a bar are only noise; the tooltip still names them. */
const THINNEST = 1.2;

/** Bars per day, week or month. The first series is on top of the stack. */
export function BarChart({
	label,
	spans,
	series,
	details,
}: {
	label: string;
	spans: readonly DaySpan[];
	series: readonly BarSeries[];
	/** More lines for the tooltip of one bar. */
	details?: (index: number) => ComponentChildren;
}) {
	const [hovered, setHovered] = useState<number | null>(null);
	const totals = spans.map((_, i) =>
		series.reduce((sum, { values }) => sum + (values[i] ?? 0), 0),
	);
	const max = Math.max(1, ...totals);
	const highest = totals.indexOf(max);
	const middleOf = (index: number) => ((index + 0.5) / spans.length) * 100;
	const heightOf = (value: number) => (value / max) * TALLEST;
	const span = hovered === null ? undefined : spans[hovered];

	return (
		<div class="tr-chart">
			<div
				class="tr-chart__bars"
				role="img"
				aria-label={label}
				onPointerLeave={() => setHovered(null)}
			>
				{spans.map(({ days }, i) => (
					<div
						key={days[0]}
						class="tr-chart__slot"
						onPointerEnter={() => setHovered(i)}
					>
						{series.map(({ label: name, tone, values }) => {
							const height = heightOf(values[i] ?? 0);
							return height >= THINNEST ? (
								<i
									key={name}
									data-tone={tone}
									style={{ height: `${height}%` }}
								/>
							) : null;
						})}
					</div>
				))}
				{highest >= 0 ? (
					<span
						class="tr-chart__peak"
						style={{
							left: `${middleOf(highest)}%`,
							bottom: `${TALLEST}%`,
							transform: `translateX(-${middleOf(highest)}%)`,
						}}
					>
						{max.toLocaleString("en-US")}
					</span>
				) : null}
			</div>
			<ChartAxis spans={spans} />
			{span && hovered !== null ? (
				<ChartTooltip at={middleOf(hovered)} title={spanTitle(span)}>
					{series.map(({ label: name, values }) => (
						<div key={name}>
							{name} {(values[hovered] ?? 0).toLocaleString("en-US")}
						</div>
					))}
					{details?.(hovered)}
				</ChartTooltip>
			) : null}
		</div>
	);
}

export function ChartLegend({ series }: { series: readonly BarSeries[] }) {
	return (
		<div class="tr-chart__legend">
			{series.map(({ label, tone, values }) => (
				<span key={label}>
					<i data-tone={tone} />
					{label}{" "}
					<b>
						{values
							.reduce((sum, value) => sum + value, 0)
							.toLocaleString("en-US")}
					</b>
				</span>
			))}
		</div>
	);
}
