import { Menu } from "obsidian";
import { useCallback } from "preact/hooks";

import { isCardBuried } from "@true-recall/core/helpers/card-state";
import { CARD_FLAG_META, type CardFlag } from "@true-recall/core/types";

import { UnburyCommand } from "@true-recall/obsidian/commands/commands/card-bury.cmd";
import { DeleteCardCommand } from "@true-recall/obsidian/commands/commands/card-delete.cmd";
import { Clickable, IconButton } from "@true-recall/obsidian/components";
import { mutate } from "@true-recall/obsidian/data";
import { ChangeNoteTypeModal } from "@true-recall/obsidian/modals/library/ChangeNoteTypeModal";
import { useApp, usePlugin } from "@true-recall/obsidian/preact";
import { notify } from "@true-recall/obsidian/services/notification.service";
import { cn } from "@true-recall/obsidian/utils/cn";
import { showMenuAt } from "@true-recall/obsidian/utils/show-menu";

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
			showMenuAt(menu, event);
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

	const openMoreMenu = (event: MouseEvent | KeyboardEvent) => {
		const menu = new Menu();
		for (const [title, run] of [
			["Unsuspend", handleUnsuspend],
			["Unbury", handleUnbury],
			["Forget progress", handleForget],
			["Change type", handleChangeType],
		] as const) {
			menu.addItem((item) => item.setTitle(title).onClick(() => void run()));
		}
		// A narrow bar has no room for the button.
		if (selectedCount < totalCount) {
			menu.addSeparator();
			menu.addItem((item) =>
				item
					.setTitle(`Select all ${totalCount.toLocaleString("en-US")}`)
					.onClick(onSelectAll),
			);
		}
		showMenuAt(menu, event);
	};

	return (
		<div class="tr-bulk" role="toolbar" aria-label="Selected cards">
			<span class="tr-bulk__count">
				{selectedCount.toLocaleString("en-US")} selected
			</span>
			{selectedCount < totalCount && (
				<BulkButton
					label={`Select all ${totalCount.toLocaleString("en-US")}`}
					onClick={onSelectAll}
					class="is-quiet"
				/>
			)}
			<span class="tr-bulk__divider" />
			<BulkButton label="Suspend" onClick={handleSuspend} />
			<BulkButton label="Flag" onClick={handleFlagMenu} />
			<BulkButton label="Move" onClick={() => void onMove()} />
			<IconButton
				icon="more-horizontal"
				ariaLabel="More actions"
				onClick={openMoreMenu}
			/>
			<BulkButton
				label="Delete"
				onClick={() => void handleDelete()}
				class="is-danger"
			/>
			<span class="tr-bulk__divider" />
			<IconButton
				icon="x"
				ariaLabel="Clear selection"
				onClick={onClearSelection}
			/>
		</div>
	);
}

function BulkButton({
	label,
	onClick,
	class: cls,
}: {
	label: string;
	onClick: (event: MouseEvent | KeyboardEvent) => void;
	class?: string;
}) {
	return (
		<Clickable class={cn("tr-bulk__button", cls)} onClick={onClick}>
			{label}
		</Clickable>
	);
}
