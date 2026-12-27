import { useEffect, useRef, useState } from "preact/hooks";

import type { CardAIPreset } from "@true-recall/core/types";

import { Clickable } from "@true-recall/obsidian/components";
import { useIcon } from "@true-recall/obsidian/preact/hooks";

import { describePolishRunMode } from "../utils/card-polish.utils";
import { resolvePresetListIndex } from "../utils/preset-list-keys";

const DESCRIPTION_LIMIT = 88;

function describePreset(preset: CardAIPreset): string {
	const description = preset.prompt.replace(/\s+/g, " ").trim();
	if (!description) return "Run this saved instruction.";
	if (description.length <= DESCRIPTION_LIMIT) return description;
	return `${description.slice(0, DESCRIPTION_LIMIT - 1).trimEnd()}…`;
}

function RowIcon() {
	const iconRef = useIcon("wand");
	return <span ref={iconRef} class="tr-ai-preset-row__icon" />;
}

interface AiPresetListProps {
	presets: CardAIPreset[];
	onRun: (preset: CardAIPreset) => void;
}

/** Card Polish presets as one-click rows, keyboard-navigable. */
export function AiPresetList({ presets, onRun }: AiPresetListProps) {
	const listRef = useRef<HTMLDivElement>(null);
	const [focusedIndex, setFocusedIndex] = useState(presets.length > 0 ? 0 : -1);

	useEffect(() => {
		const rows =
			listRef.current?.querySelectorAll<HTMLElement>("[role='menuitem']");
		rows?.[focusedIndex]?.focus();
	}, [focusedIndex]);

	const handleKeyDown = (event: KeyboardEvent) => {
		if ((event.target as HTMLElement | null)?.matches("input, textarea"))
			return;
		const next = resolvePresetListIndex(event, focusedIndex, presets.length);
		if (next === null) return;
		event.preventDefault();
		setFocusedIndex(next);
	};

	return (
		<div class="tr-ai-preset-list">
			<div
				class="tr-ai-preset-list__rows"
				role="menu"
				tabIndex={-1}
				onKeyDown={handleKeyDown}
			>
				{presets.map((preset) => (
					<Clickable
						key={preset.id}
						class="tr-ai-preset-row"
						role="menuitem"
						title={preset.prompt}
						onClick={() => onRun(preset)}
					>
						<RowIcon />
						<span class="tr-ai-preset-row__copy">
							<strong>{preset.name}</strong>
							<small>{describePreset(preset)}</small>
						</span>
						<span class="tr-ai-preset-row__mode">
							{describePolishRunMode(preset)}
						</span>
					</Clickable>
				))}
			</div>
		</div>
	);
}
