import { cn } from "@true-recall/obsidian/utils/cn";

import { Clickable } from "./Clickable";

interface SegmentsProps<T extends string | number> {
	label: string;
	value: T;
	options: readonly { value: T; label: string }[];
	onChange: (value: T) => void;
}

/** One choice out of a few, always visible. */
export function Segments<T extends string | number>({
	label,
	value,
	options,
	onChange,
}: SegmentsProps<T>) {
	return (
		<div class="tr-segments" role="radiogroup" aria-label={label}>
			{options.map((option) => (
				<Clickable
					key={option.value}
					role="radio"
					aria-checked={option.value === value}
					class={cn("tr-segment", option.value === value && "is-active")}
					onClick={() => onChange(option.value)}
				>
					{option.label}
				</Clickable>
			))}
		</div>
	);
}
