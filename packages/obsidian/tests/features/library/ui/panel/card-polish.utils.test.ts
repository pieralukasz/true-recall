import { describe, expect, it } from "vitest";

import { DEFAULT_SETTINGS } from "@true-recall/core/constants";
import type { CardAIPreset, TrueRecallSettings } from "@true-recall/core/types";

import { runnableCardPolishPresets } from "@true-recall/obsidian/features/library/ui/panel/utils/card-polish.utils";

const OWN: CardAIPreset = {
	id: "preset-1",
	name: "Fix formatting",
	prompt: "Fix the formatting of this card.",
	autoApply: false,
	builtin: false,
};

function runnableIds(overrides: Partial<TrueRecallSettings> = {}): string[] {
	return runnableCardPolishPresets({
		...DEFAULT_SETTINGS,
		openRouterApiKey: "key",
		cardPolish: { userPresets: [OWN], customPromptAutoApply: false },
		...overrides,
	}).map((preset) => preset.id);
}

describe("runnableCardPolishPresets", () => {
	it("offers the local built-in and own presets with the user's own key", () => {
		expect(runnableIds()).toEqual(["builtin-polish-clean", OWN.id]);
	});

	it("adds the server presets for the Pro provider", () => {
		expect(runnableIds({ providerType: "pro", proKey: "sk-pro" })).toHaveLength(
			6,
		);
	});

	it("leaves out disabled presets", () => {
		expect(
			runnableIds({
				cardPolish: {
					userPresets: [{ ...OWN, disabled: true }],
					customPromptAutoApply: false,
				},
			}),
		).toEqual(["builtin-polish-clean"]);
	});

	it.each([
		["AI is switched off", { pluginStates: { "ai-assistant": false } }],
		["there is no provider", { openRouterApiKey: "" }],
	])("is empty when %s", (_label, overrides) => {
		expect(runnableIds(overrides)).toEqual([]);
	});
});
