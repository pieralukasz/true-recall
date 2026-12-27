import { describe, expect, it } from "vitest";

import {
	cardLine,
	relativeDate,
	shortDuration,
} from "@true-recall/obsidian/features/library/ui/browser/helpers/card-text";

describe("cardLine", () => {
	it.each([
		[
			"Czym jest **[[samoindukcja|SEM]]**?\n\nw skrócie",
			"Czym jest SEM? w skrócie",
		],
		[
			"Co oznacza $\\Delta T$ w $Q = m \\cdot c \\cdot \\Delta T$?",
			"Co oznacza ΔT w Q = m · c · ΔT?",
		],
		["$\\frac{k}{\\rho}$", "k/ρ"],
		["$U_{imp}$", "Uimp"],
		["$$\\unknown x$$", "\\unknown x"],
		["kosztuje $5", "kosztuje $5"],
		["![[attachments/clip.mp4]]", "clip.mp4"],
		["![](https://a.b/c.png)", "c.png"],
		["", ""],
	])("shows %j on one line", (markdown, line) => {
		expect(cardLine(markdown)).toBe(line);
	});
});

describe("dates", () => {
	const now = new Date("2026-12-27T12:00:00Z");

	it.each([
		["2026-12-27T12:00:10Z", "now"],
		["2026-12-27T12:10:00Z", "in 10 min"],
		["2026-12-27T09:00:00Z", "3 h ago"],
		["2026-12-28T12:00:00Z", "in 1 day"],
		["2026-09-03T12:00:00Z", "4 mo ago"],
		["2028-12-27T12:00:00Z", "in 2 yr"],
	])("describes %s", (iso, text) => {
		expect(relativeDate(iso, now)).toBe(text);
	});

	it("rounds to whole units and never to zero", () => {
		expect(shortDuration(0)).toBe("–");
		expect(shortDuration(0.01)).toBe("1 h");
		expect(shortDuration(0.98)).toBe("24 h");
		expect(shortDuration(30.4)).toBe("30 days");
		expect(shortDuration(364)).toBe("12 mo");
	});
});
