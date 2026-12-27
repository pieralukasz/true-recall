import { describe, expect, it } from "vitest";

import {
	futureSpans,
	pastSpans,
} from "@true-recall/core/metrics/stats/stats-period";

import { axisLabels } from "@true-recall/obsidian/features/metrics/ui/stats/helpers/chart-spans";
import { nextPresets } from "@true-recall/obsidian/features/metrics/ui/stats/hooks/use-stats-filter";

describe("axisLabels", () => {
	const today = new Date(2026, 11, 27, 16);

	it("never puts two labels on top of each other or past the ends", () => {
		const charts = [
			...(["1m", "3m", "1y"] as const).flatMap((period) => [
				pastSpans(period, today),
				futureSpans(period, today),
			]),
			...["2026-12-27", "2026-10-02", "2025-01-15", "2019-06-01"].map((first) =>
				pastSpans("all", today, first),
			),
		];
		for (const spans of charts) {
			const labels = axisLabels(spans);
			labels.forEach(({ at }, i) => {
				expect(at).toBeGreaterThan(1);
				expect(at).toBeLessThan(99);
				const previous = labels[i - 1];
				if (previous) expect(at - previous.at).toBeGreaterThanOrEqual(7);
			});
		}
	});
});

describe("nextPresets", () => {
	const all = ["Default", "Coding", "Language"];

	it("goes from all to one, adds more, and back to all", () => {
		const one = nextPresets(null, "Coding", all);
		expect(one).toEqual(new Set(["Coding"]));
		const two = nextPresets(one, "Default", all);
		expect(two).toEqual(new Set(["Default", "Coding"]));
		expect(nextPresets(two, "Language", all)).toBeNull();
		expect(nextPresets(one, "Coding", all)).toBeNull();
	});

	it("forgets presets that no longer exist", () => {
		expect(nextPresets(new Set(["Deleted"]), "Coding", all)).toEqual(
			new Set(["Coding"]),
		);
	});
});
