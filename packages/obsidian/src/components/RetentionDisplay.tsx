import { FSRS_COLORS } from "@true-recall/obsidian/helpers/fsrs-colors";

interface RetentionDisplayProps {
	newCount: number;
	learningCount: number;
	learningPending?: number;
}

/**
 * Row-level R-Mode readout: what you chose to take in (new) and what has a
 * real short deadline (learning). Mean retrievability and pool size are left
 * out: FSRS drives every deck toward the same retention target, so both read
 * almost identically on every row. Zeros stay blank, and a row with nothing
 * waiting is dimmed. The full breakdown is on hover.
 */
export function RetentionDisplay({
	newCount,
	learningCount,
	learningPending = 0,
}: RetentionDisplayProps) {
	return (
		<span class="tr-counts tr-counts--r-mode">
			<span class={FSRS_COLORS.new.textCls} title="New cards">
				{newCount || ""}
			</span>
			<span
				class={FSRS_COLORS.learning.textCls}
				title={`${learningCount} learning cards due now${
					learningPending > 0 ? ` · ${learningPending} scheduled later` : ""
				}`}
			>
				{learningCount || ""}
			</span>
		</span>
	);
}
