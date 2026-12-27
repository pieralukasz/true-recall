import {
	futureSpans,
	pastSpans,
	sumDays,
} from "../../src/metrics/stats/stats-period";

const today = new Date(2026, 11, 27, 16);

describe("pastSpans", () => {
	it("covers every day once and ends today", () => {
		for (const period of ["1m", "3m", "1y"] as const) {
			const days = pastSpans(period, today).flatMap((span) => span.days);
			expect(new Set(days).size).toBe(days.length);
			expect([...days].sort()).toEqual(days);
			expect(days.at(-1)).toBe("2026-12-27");
		}
	});

	it("reaches back to the first day when asked for everything", () => {
		const spans = pastSpans("all", today, "2024-02-28");
		expect(spans[0]?.days[0]).toBe("2024-02-28");
		expect(spans.flatMap((span) => span.days)).toContain("2024-02-29");
		expect(spans.at(-1)?.days.at(-1)).toBe("2026-12-27");
		expect(spans.length).toBeLessThan(100);
	});

	it("still draws something without any history", () => {
		expect(pastSpans("all", today)).toHaveLength(30);
		expect(pastSpans("all", today, "2026-12-27")).toHaveLength(1);
	});
});

describe("futureSpans", () => {
	it("starts today and does not leave gaps", () => {
		const days = futureSpans("1y", today).flatMap((span) => span.days);
		expect(days[0]).toBe("2026-12-27");
		expect(days[1]).toBe("2026-12-28");
		expect(new Set(days).size).toBe(364);
	});

	it("reaches the last planned day when asked for everything", () => {
		const days = futureSpans("all", today, "2028-02-29").flatMap(
			(span) => span.days,
		);
		expect(days[0]).toBe("2026-12-27");
		expect(days.at(-1)).toBe("2028-02-29");
		expect(futureSpans("all", today)).toHaveLength(30);
	});
});

it("sums only the days of the span", () => {
	const values: Record<string, number> = { "2026-12-26": 2, "2026-12-27": 3 };
	const [span] = pastSpans("1y", today).slice(-1);
	expect(sumDays(span ?? { days: [] }, (day) => values[day] ?? 0)).toBe(5);
});
