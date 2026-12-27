import { CARD_FLAG_META, type CardFlag } from "@true-recall/core/types";

import { useIcon } from "@true-recall/obsidian/preact";
import { cn } from "@true-recall/obsidian/utils/cn";

import type { SelectModifiers } from "../helpers/browser-selection";
import { cardStateOf } from "../helpers/card-state";
import type { ColumnDef } from "../helpers/column-defs";
import type { BrowserCard } from "../types";
import { StateMark } from "./StateMark";

interface CardRowProps {
	card: BrowserCard;
	columns: ColumnDef[];
	gridTemplate: string;
	top: number;
	selected: boolean;
	previewing: boolean;
	onSelect: (cardId: string, modifiers?: SelectModifiers) => void;
	onPreview: (card: BrowserCard) => void;
}

/** A click opens the card; a click on its mark selects it. */
export function CardRow({
	card,
	columns,
	gridTemplate,
	top,
	selected,
	previewing,
	onSelect,
	onPreview,
}: CardRowProps) {
	const checkRef = useIcon("check");
	const toggle = () => onSelect(card.id, { ctrlKey: true });

	return (
		<div
			class={cn(
				"tr-card-row",
				selected && "is-selected",
				previewing && "is-open",
			)}
			style={{ gridTemplateColumns: gridTemplate, top: `${top}px` }}
			role="option"
			aria-selected={selected}
			tabIndex={0}
			onClick={(event) => {
				if (event.shiftKey) onSelect(card.id, { shiftKey: true });
				else if (event.ctrlKey || event.metaKey) toggle();
				else onPreview(card);
			}}
			onKeyDown={(event) => {
				if (event.key !== "Enter" && event.key !== " ") return;
				event.preventDefault();
				event.stopPropagation();
				if (event.key === "Enter") onPreview(card);
				else toggle();
			}}
			onContextMenu={(event) => {
				event.preventDefault();
				toggle();
			}}
		>
			{/* biome-ignore lint/a11y/useKeyWithClickEvents: Space on the row does the same */}
			{/* biome-ignore lint/a11y/noStaticElementInteractions: a larger target for the mouse, not a control of its own */}
			<span
				class="tr-card-row__mark"
				onClick={(event) => {
					event.stopPropagation();
					onSelect(card.id, {
						shiftKey: event.shiftKey,
						ctrlKey: !event.shiftKey,
					});
				}}
			>
				<StateMark state={cardStateOf(card)} />
				<span ref={checkRef} class="tr-card-row__check" aria-hidden="true" />
			</span>
			{columns.map((column) => (
				<Cell key={column.key} column={column} card={card} />
			))}
		</div>
	);
}

function Cell({ column, card }: { column: ColumnDef; card: BrowserCard }) {
	const value = column.accessor(card);
	const flag = CARD_FLAG_META[card.flag as CardFlag];
	return (
		<span
			class={cn("tr-card-row__cell", column.width === "fill" && "is-main")}
			data-align={column.align}
			title={value}
		>
			{column.key === "question" && card.flag !== 0 && flag ? (
				<span
					class="tr-flag"
					style={{ backgroundColor: flag.color }}
					title={`${flag.label} flag`}
				/>
			) : null}
			{value || (column.key === "question" ? <em>Empty question</em> : "")}
		</span>
	);
}
