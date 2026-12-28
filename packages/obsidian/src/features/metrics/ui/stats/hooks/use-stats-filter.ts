import { type ReadonlySignal, useSignal } from "@preact/signals";
import { useCallback, useMemo } from "preact/hooks";

import type { TrueRecallSettings } from "@true-recall/core/types";

import { Q, useQuery } from "@true-recall/obsidian/data";

export interface StatsFilter {
	/** Selected presets, or null for all of them. */
	presets: ReadonlySignal<ReadonlySet<string> | null>;
	presetNames: string[];
	showArchived: ReadonlySignal<boolean>;
	togglePreset: (name: string) => void;
	showAllPresets: () => void;
	toggleArchived: () => void;
}

/** From "all", picking a preset shows only that one; further picks add to it. */
export function nextPresets(
	selected: ReadonlySet<string> | null,
	name: string,
	all: readonly string[],
): ReadonlySet<string> | null {
	const next = new Set(selected ?? []);
	if (next.has(name)) next.delete(name);
	else next.add(name);
	const known = all.filter((preset) => next.has(preset));
	return known.length === 0 || known.length === all.length
		? null
		: new Set(known);
}

export function useStatsFilter(): StatsFilter {
	const settings = useQuery<TrueRecallSettings>(Q.SETTINGS).value;
	const presets = useSignal<ReadonlySet<string> | null>(null);
	const showArchived = useSignal(false);
	const presetNames = useMemo(
		() => settings.fsrsPresets.map((preset) => preset.name),
		[settings],
	);

	const togglePreset = useCallback(
		(name: string) => {
			presets.value = nextPresets(presets.value, name, presetNames);
		},
		[presets, presetNames],
	);
	const showAllPresets = useCallback(() => {
		presets.value = null;
	}, [presets]);
	const toggleArchived = useCallback(() => {
		showArchived.value = !showArchived.value;
	}, [showArchived]);

	return {
		presets,
		presetNames,
		showArchived,
		togglePreset,
		showAllPresets,
		toggleArchived,
	};
}
