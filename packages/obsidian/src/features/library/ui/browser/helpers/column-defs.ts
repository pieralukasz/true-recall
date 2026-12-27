import { State } from "ts-fsrs";

import type { BrowserCard } from "../types";
import { cardStateOf, STATE_NAMES } from "./card-state";
import { cardLine, relativeDate, shortDuration } from "./card-text";

export interface ColumnDef {
	key: string;
	label: string;
	/** SQL column name for ORDER BY */
	sqlColumn: string;
	/** Pixels, or "fill" for the space that is left. */
	width: number | "fill";
	sortable: boolean;
	defaultVisible: boolean;
	align: "left" | "right";
	/** Get display value from a card */
	accessor: (card: BrowserCard) => string;
}

function formatTimestamp(ms: number | null): string {
	return ms ? new Date(ms).toLocaleDateString() : "–";
}

type ColumnOptions = Pick<
	ColumnDef,
	"key" | "label" | "sqlColumn" | "width" | "accessor"
> &
	Partial<ColumnDef>;

function column(options: ColumnOptions): ColumnDef {
	return {
		sortable: true,
		defaultVisible: false,
		align: typeof options.width === "number" ? "right" : "left",
		...options,
	};
}

export const ALL_COLUMNS: ColumnDef[] = [
	column({
		key: "question",
		label: "Question",
		sqlColumn: "question",
		width: "fill",
		defaultVisible: true,
		accessor: (c) => cardLine(c.question),
	}),
	column({
		key: "answer",
		label: "Answer",
		sqlColumn: "answer",
		width: "fill",
		accessor: (c) => cardLine(c.answer),
	}),
	column({
		key: "sourceNote",
		label: "Note",
		sqlColumn: "source_uid",
		width: 176,
		defaultVisible: true,
		align: "left",
		accessor: (c) => c.sourceNoteName ?? "No note",
	}),
	column({
		key: "due",
		label: "Due",
		sqlColumn: "due",
		width: 88,
		defaultVisible: true,
		// A new card has a date in the database, but nothing is due yet.
		accessor: (c) => (c.state === State.New ? "–" : relativeDate(c.due)),
	}),
	column({
		key: "stability",
		label: "Stability",
		sqlColumn: "stability",
		width: 76,
		defaultVisible: true,
		accessor: (c) => shortDuration(c.stability),
	}),
	column({
		key: "reps",
		label: "Reviews",
		sqlColumn: "reps",
		width: 60,
		defaultVisible: true,
		accessor: (c) => String(c.reps),
	}),
	column({
		key: "state",
		label: "State",
		sqlColumn: "state",
		width: 84,
		align: "left",
		accessor: (c) => STATE_NAMES[cardStateOf(c)],
	}),
	column({
		key: "difficulty",
		label: "Difficulty",
		sqlColumn: "difficulty",
		width: 76,
		accessor: (c) => c.difficulty.toFixed(1),
	}),
	column({
		key: "lapses",
		label: "Forgotten",
		sqlColumn: "lapses",
		width: 76,
		accessor: (c) => String(c.lapses),
	}),
	column({
		key: "interval",
		label: "Interval",
		sqlColumn: "scheduled_days",
		width: 76,
		accessor: (c) => shortDuration(c.scheduledDays),
	}),
	column({
		key: "created",
		label: "Created",
		sqlColumn: "created_at",
		width: 92,
		accessor: (c) => formatTimestamp(c.createdAt),
	}),
	column({
		key: "lastReview",
		label: "Last review",
		sqlColumn: "last_review",
		width: 92,
		accessor: (c) => (c.lastReview ? relativeDate(c.lastReview) : "–"),
	}),
	column({
		key: "cardType",
		label: "Type",
		sqlColumn: "card_type",
		width: 112,
		align: "left",
		accessor: (c) => c.cardType,
	}),
	column({
		key: "createdVia",
		label: "Created by",
		sqlColumn: "created_via",
		width: 100,
		align: "left",
		accessor: (c) => c.createdVia ?? "manual",
	}),
	column({
		key: "edits",
		label: "Edits",
		sqlColumn: "edit_count",
		width: 56,
		accessor: (c) => String(c.editCount),
	}),
	column({
		key: "aiEdits",
		label: "AI edits",
		sqlColumn: "ai_edit_count",
		width: 64,
		accessor: (c) => String(c.aiEditCount),
	}),
	column({
		key: "lastEdited",
		label: "Last edited",
		sqlColumn: "content_edited_at",
		width: 92,
		accessor: (c) => formatTimestamp(c.contentEditedAt),
	}),
	column({
		key: "preset",
		label: "Preset",
		sqlColumn: "",
		width: 100,
		sortable: false,
		align: "left",
		accessor: (c) => c.presetName ?? "Default",
	}),
];

export const DEFAULT_VISIBLE_KEYS = ALL_COLUMNS.filter(
	(c) => c.defaultVisible,
).map((c) => c.key);

const MARK_WIDTH = 20;
const COLUMN_GAP = 12;
/** Under this a question is cut before it says anything. */
const MIN_FILL_WIDTH = 260;

/**
 * The columns that fit `width`. The last ones go first; the due date stays the
 * longest and the question always.
 */
export function fitColumns(
	columns: readonly ColumnDef[],
	width: number,
): ColumnDef[] {
	const fitting = [...columns];
	const needed = () =>
		fitting.reduce(
			(sum, { width: own }) =>
				sum + COLUMN_GAP + (own === "fill" ? MIN_FILL_WIDTH : own),
			MARK_WIDTH,
		);
	while (fitting.length > 1 && needed() > width) {
		const last = fitting.findLastIndex(
			({ key }) => key !== "question" && key !== "due",
		);
		fitting.splice(last > 0 ? last : fitting.length - 1, 1);
	}
	return fitting;
}

export function gridTemplate(columns: readonly ColumnDef[]): string {
	return [
		`${MARK_WIDTH}px`,
		...columns.map(({ width }) =>
			width === "fill" ? "minmax(0, 1fr)" : `${width}px`,
		),
	].join(" ");
}
