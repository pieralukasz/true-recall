import { Menu } from "obsidian";
import { useCallback } from "preact/hooks";

import { isCardBuried } from "@true-recall/core/helpers/card-state";
import { CARD_FLAG_META, type CardFlag } from "@true-recall/core/types";

import { UnburyCommand } from "@true-recall/obsidian/commands/commands/card-bury.cmd";
import { DeleteCardCommand } from "@true-recall/obsidian/commands/commands/card-delete.cmd";
import { Clickable } from "@true-recall/obsidian/components";
import { mutate } from "@true-recall/obsidian/data";
import { ChangeNoteTypeModal } from "@true-recall/obsidian/modals/library/ChangeNoteTypeModal";
import { useApp, usePlugin } from "@true-recall/obsidian/preact";
import { notify } from "@true-recall/obsidian/services/notification.service";
import { isDomInstance } from "@true-recall/obsidian/utils/dom";

interface BulkActionsBarProps {
	selectedCount: number;
	selectedIds: ReadonlySet<string>;
	onClearSelection: () => void;
	onSelectAll: () => void;
	totalCount: number;
	onMove: () => Promise<void>;
}

export function BulkActionsBar({
	selectedCount,
	selectedIds,
	onClearSelection,
	onSelectAll,
	totalCount,
	onMove,
}: BulkActionsBarProps) {
	const app = useApp();
	const plugin = usePlugin();
	const ids = Array.from(selectedIds);

	const handleSuspend = useCallback(() => {
		const count = plugin.cardStore.cards.bulkSuspend(ids);
		mutate("card:suspended", () => {});
		notify().success(`Suspended ${count} cards`);
		onClearSelection();
	}, [ids, plugin, onClearSelection]);

	const handleUnsuspend = useCallback(() => {
		const count = plugin.cardStore.cards.bulkUnsuspend(ids);
		mutate("card:unsuspended", () => {});
		notify().success(`Unsuspended ${count} cards`);
		onClearSelection();
	}, [ids, plugin, onClearSelection]);

	const handleFlagMenu = useCallback(
		(event: MouseEvent | KeyboardEvent) => {
			const menu = new Menu();
			for (const flag of [0, 1, 2, 3, 4, 5, 6, 7] as CardFlag[]) {
				const meta = CARD_FLAG_META[flag];
				menu.addItem((item) =>
					item
						.setTitle(flag === 0 ? "Remove flag" : `Flag: ${meta.label}`)
						.setIcon(flag === 0 ? "flag-off" : "flag")
						.onClick(() => {
							const count = plugin.cardStore.cards.bulkSetFlag(ids, flag);
							mutate("cards:bulk", () => {});
							notify().success(
								flag === 0
									? `Removed flag from ${count} cards`
									: `Flagged ${count} cards: ${meta.label}`,
							);
							onClearSelection();
						}),
				);
			}
			if (isDomInstance(event, MouseEvent)) menu.showAtMouseEvent(event);
			else {
				const el = event.target as HTMLElement;
				const rect = el.getBoundingClientRect();
				menu.showAtPosition({ x: rect.left, y: rect.bottom });
			}
		},
		[ids, plugin, onClearSelection],
	);

	const handleUnbury = useCallback(async () => {
		const buriedIds = ids.filter((id) =>
			isCardBuried(plugin.cardStore.get(id)?.buriedUntil),
		);
		if (buriedIds.length === 0) {
			notify().warning("No buried cards in selection");
			return;
		}
		const cmd = new UnburyCommand(buriedIds);
		await plugin.commandService?.execute(cmd);
		notify().success(`Unburied ${buriedIds.length} cards`);
		onClearSelection();
	}, [ids, plugin, onClearSelection]);

	const handleForget = useCallback(() => {
		const count = plugin.cardStore.cards.bulkForget(ids);
		if (count === 0) {
			notify().warning("Forget is only available for non-New cards");
			return;
		}
		plugin.sessionPersistence?.removeReviewedCards(ids);
		mutate("card:reset", () => {});
		notify().cardsForgotten(count);
		onClearSelection();
	}, [ids, plugin, onClearSelection]);

	const handleChangeType = useCallback(async () => {
		const noteInfos = plugin.cardStore.cards.getNoteInfoForCardIds(ids);
		if (noteInfos.length === 0) return;

		const uniqueTypeIds = new Set(noteInfos.map((n) => n.noteTypeId));
		if (uniqueTypeIds.size > 1) {
			notify().error(
				"Selected cards have different note types. Select cards of one type.",
			);
			return;
		}

		const firstNoteInfo = noteInfos[0];
		if (!firstNoteInfo) return;
		const currentTypeId = firstNoteInfo.noteTypeId;
		const currentNoteType = plugin.cardStore.noteTypes.getById(currentTypeId);
		if (!currentNoteType) return;

		const allNoteTypes = plugin.cardStore.noteTypes.getAll();

		const modal = new ChangeNoteTypeModal(app, {
			currentNoteType,
			availableNoteTypes: allNoteTypes,
			noteCount: noteInfos.length,
		});

		const result = await modal.openAndWait();
		if (result.cancelled || !result.targetNoteTypeId || !result.fieldMapping)
			return;

		let totalCreated = 0;
		let totalDeleted = 0;

		for (const info of noteInfos) {
			const r = plugin.flashcardManager.changeNoteType(
				info.noteId,
				result.targetNoteTypeId,
				result.fieldMapping,
			);
			totalCreated += r.createdCardIds.length;
			totalDeleted += r.deletedCardIds.length;
		}

		const parts: string[] = [`${noteInfos.length} note(s) changed`];
		if (totalCreated > 0) parts.push(`${totalCreated} cards created`);
		if (totalDeleted > 0) parts.push(`${totalDeleted} cards removed`);
		notify().success(parts.join(", "));
		onClearSelection();
	}, [ids, plugin, app, onClearSelection]);

	const handleDelete = useCallback(async () => {
		const { confirm } = await import(
			"@true-recall/obsidian/modals/shared/ConfirmModal"
		);
		if (!(await confirm(app, { message: `Delete ${ids.length} cards?` })))
			return;
		const cmd = new DeleteCardCommand(ids);
		await plugin.commandService?.execute(cmd);
		notify().cardsDeletedWithUndo(cmd.deletedCount, () => {
			void plugin.commandService?.undo();
		});
		onClearSelection();
	}, [ids, plugin, app, onClearSelection]);

	return (
		<div class="ep:shrink-0 ep:flex ep:items-center ep:gap-2 ep:px-3 ep:py-2 ep:bg-obs-interactive/5 ep:border-b ep:border-obs-interactive/20">
			<span class="ep:text-sm ep:font-medium ep:text-obs-normal">
				{selectedCount} selected
			</span>

			{selectedCount < totalCount && (
				<Clickable
					class="ep:text-[11px] ep:text-obs-interactive tr-faux-underline"
					onClick={onSelectAll}
				>
					Select all {totalCount}
				</Clickable>
			)}

			<div class="ep:ml-auto ep:flex ep:items-center ep:gap-1.5">
				<ActionButton label="Suspend" onClick={handleSuspend} />
				<ActionButton label="Unsuspend" onClick={handleUnsuspend} />
				<ActionButton label="Unbury" onClick={() => void handleUnbury()} />
				<ActionButton label="Flag" onClick={handleFlagMenu} />
				<ActionButton label="Forget" onClick={handleForget} />
				<ActionButton
					label="Change type"
					onClick={() => void handleChangeType()}
				/>
				<ActionButton label="Move" onClick={() => void onMove()} />
				<ActionButton
					label="Delete"
					onClick={() => void handleDelete()}
					danger
				/>
			</div>

			<Clickable
				class="ep:p-1 ep:rounded ep:hover:bg-obs-modifier-hover ep:text-obs-muted"
				onClick={onClearSelection}
			>
				<svg
					width="14"
					height="14"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					aria-hidden="true"
				>
					<line x1="18" y1="6" x2="6" y2="18" />
					<line x1="6" y1="6" x2="18" y2="18" />
				</svg>
			</Clickable>
		</div>
	);
}

function ActionButton({
	label,
	onClick,
	danger = false,
}: {
	label: string;
	onClick: (e: MouseEvent | KeyboardEvent) => void;
	danger?: boolean;
}) {
	return (
		<Clickable
			class={`ep:px-2.5 ep:py-1 ep:rounded ep:text-[11px] ep:font-medium ep:border ep:border-obs-border ep:hover:bg-obs-modifier-hover ${
				danger
					? "ep:text-obs-error ep:hover:border-obs-error/30"
					: "ep:text-obs-normal"
			}`}
			onClick={onClick}
		>
			{label}
		</Clickable>
	);
}
