import { listCardPolishPresets } from "@true-recall/core/ai/workflows/card-polish-builtins";
import type { CardAIPreset, TrueRecallSettings } from "@true-recall/core/types";

import { isPluginEnabled } from "@true-recall/obsidian/plugin/plugin-utils";

/** Card Polish presets the user can run now; empty when AI is off. */
export function runnableCardPolishPresets(
	settings: TrueRecallSettings,
): CardAIPreset[] {
	if (!isPluginEnabled(settings, "card-polish")) return [];
	return listCardPolishPresets(settings).filter((preset) => !preset.disabled);
}

/** What a preset does with its result, in the same words on every surface. */
export function describePolishRunMode(
	preset: Pick<CardAIPreset, "autoApply" | "autoApplyNewCards">,
): string {
	if (preset.autoApply && preset.autoApplyNewCards) return "Apply all";
	if (preset.autoApply) return "Apply edit";
	if (preset.autoApplyNewCards) return "Apply new";
	return "Preview";
}
