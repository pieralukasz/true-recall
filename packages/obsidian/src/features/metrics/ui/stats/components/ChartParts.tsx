import type { ComponentChildren } from "preact";

import type { DaySpan } from "@true-recall/core/metrics/stats/stats-period";

import { cn } from "@true-recall/obsidian/utils/cn";

import { axisLabels } from "../helpers/chart-spans";

export function ChartAxis({ spans }: { spans: readonly DaySpan[] }) {
	const labels = axisLabels(spans);
	return (
		<div
			class={cn("tr-chart__axis", labels.length > 7 && "is-dense")}
			aria-hidden="true"
		>
			{labels.map(({ text, at }) => (
				<span key={at} style={{ left: `${at}%` }}>
					{text}
				</span>
			))}
		</div>
	);
}

/** Floats over the chart at `at` percent and leans inwards near its ends. */
export function ChartTooltip({
	at,
	title,
	children,
}: {
	at: number;
	title: string;
	children?: ComponentChildren;
}) {
	return (
		<div
			class="tr-chart__tooltip"
			style={{ left: `${at}%`, transform: `translateX(-${at}%)` }}
		>
			<strong>{title}</strong>
			{children}
		</div>
	);
}
