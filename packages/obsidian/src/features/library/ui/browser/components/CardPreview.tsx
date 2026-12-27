import type { ComponentChildren } from "preact";
import { State } from "ts-fsrs";

import { Clickable, IconButton } from "@true-recall/obsidian/components";
import { LivePreviewField } from "@true-recall/obsidian/features/study/ui/review/components/LivePreviewField";
import { useNoteTypeCss } from "@true-recall/obsidian/features/study/ui/review/hooks/useNoteTypeCss";
import {
	useApp,
	usePlugin,
} from "@true-recall/obsidian/preact/ObsidianContext";
import { cn } from "@true-recall/obsidian/utils/cn";

import { cardStateOf, STATE_NAMES } from "../helpers/card-state";
import { relativeDate, shortDuration } from "../helpers/card-text";
import { cardTypeName, creatorName } from "../helpers/facets";
import type { BrowserCard } from "../types";
import { openCardPreviewModal } from "./CardPreviewModal";
import { StateMark } from "./StateMark";
import { IOCardRenderer } from "@true-recall/plugins/image-occlusion";

interface CardPreviewProps {
	card: BrowserCard;
	onClose: () => void;
	onContentChange?: (value: string, field: "question" | "answer") => void;
	onMove?: () => void;
	onEdit?: () => void;
}

export function CardPreview({
	card,
	onClose,
	onContentChange,
	onMove,
	onEdit,
}: CardPreviewProps) {
	const app = useApp();
	const plugin = usePlugin();
	const isImageOcclusion =
		card.cardType === "image-occlusion" &&
		!!card.ioImagePath &&
		!!card.ioRegionsJson;
	const noteTypeCss = useNoteTypeCss(
		card.noteTypeId,
		card.templateOrd,
		card.cardType === "cloze",
	);
	const fieldCls = cn(
		"true-recall-card-preview-markdown",
		noteTypeCss?.className,
	);

	const state = cardStateOf(card);
	const sourcePath = card.sourceNotePath ?? card.sourceNoteName;

	return (
		<div class="tr-card-detail">
			{noteTypeCss && <style>{noteTypeCss.css}</style>}
			<div class="tr-card-detail__head">
				<span class="tr-card-detail__state">
					<StateMark state={state} />
					{STATE_NAMES[state]}
				</span>
				<IconButton
					icon="eye"
					ariaLabel="Preview as in a review"
					onClick={() => openCardPreviewModal(app, plugin, card)}
				/>
				{onEdit && (
					<IconButton icon="pencil" ariaLabel="Edit card" onClick={onEdit} />
				)}
				{onMove && (
					<IconButton
						icon="folder-input"
						ariaLabel="Move card"
						onClick={onMove}
					/>
				)}
				<IconButton icon="x" ariaLabel="Close" onClick={onClose} />
			</div>

			<div class="tr-card-detail__question">
				{isImageOcclusion ? (
					<IOCardRenderer
						imagePath={card.ioImagePath}
						regionsJson={card.ioRegionsJson}
						templateOrd={card.templateOrd}
						revealed={false}
						class={noteTypeCss?.className}
					/>
				) : card.question ? (
					<LivePreviewField
						content={card.question}
						field="question"
						sourcePath={card.sourceNotePath ?? ""}
						cls={fieldCls}
						onContentChange={onContentChange}
					/>
				) : (
					<div class="tr-card-detail__none">No question</div>
				)}
			</div>
			<div class="tr-card-detail__answer">
				{isImageOcclusion ? (
					<IOCardRenderer
						imagePath={card.ioImagePath}
						regionsJson={card.ioRegionsJson}
						templateOrd={card.templateOrd}
						revealed
					/>
				) : card.answer ? (
					<LivePreviewField
						content={card.answer}
						field="answer"
						sourcePath={card.sourceNotePath ?? ""}
						cls={fieldCls}
						onContentChange={onContentChange}
					/>
				) : (
					<div class="tr-card-detail__none">No answer</div>
				)}
			</div>

			<dl class="tr-card-detail__facts">
				{card.state !== State.New && (
					<Fact label="Due">
						{`${formatDay(card.due)}, ${relativeDate(card.due)}`}
					</Fact>
				)}
				<Fact label="Interval">{shortDuration(card.scheduledDays)}</Fact>
				<Fact label="Stability">{shortDuration(card.stability)}</Fact>
				<Fact label="Difficulty">
					{card.difficulty > 0 ? `${card.difficulty.toFixed(1)} of 10` : "–"}
				</Fact>
				<Fact label="Reviews">
					{card.lapses > 0
						? `${card.reps}, forgotten ${card.lapses}×`
						: String(card.reps)}
				</Fact>
				{card.lastReview && (
					<Fact label="Last review">{relativeDate(card.lastReview)}</Fact>
				)}
			</dl>
			<dl class="tr-card-detail__facts">
				<Fact label="Note">
					{sourcePath ? (
						<Clickable
							class="tr-card-detail__link"
							title={card.sourceNoteName ?? undefined}
							onClick={() =>
								void app.workspace.openLinkText(sourcePath, "", false)
							}
						>
							{card.sourceNoteName}
						</Clickable>
					) : (
						"None"
					)}
				</Fact>
				{card.projects.length > 0 && (
					<Fact label="Projects">{card.projects.join(", ")}</Fact>
				)}
				<Fact label="Preset">{card.presetName ?? "Default"}</Fact>
				<Fact label="Type">{cardTypeName(card.cardType)}</Fact>
				<Fact label="Created by">
					{creatorName(card.createdVia ?? "manual")}
				</Fact>
				{card.editCount > 0 && (
					<Fact label="Edits">
						{card.aiEditCount > 0
							? `${card.editCount}, ${card.aiEditCount} by AI`
							: String(card.editCount)}
					</Fact>
				)}
				{card.contentEditedAt !== null && (
					<Fact label="Last edited">
						{relativeDate(new Date(card.contentEditedAt).toISOString())}
					</Fact>
				)}
			</dl>
		</div>
	);
}

function Fact({
	label,
	children,
}: {
	label: string;
	children: ComponentChildren;
}) {
	return (
		<>
			<dt>{label}</dt>
			<dd>{children}</dd>
		</>
	);
}

function formatDay(iso: string): string {
	return new Date(iso).toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		year: "numeric",
	});
}
