import { FSRS_COLORS } from "@true-recall/obsidian/helpers/fsrs-colors";

interface CountColumnsProps {
	newCount: number;
	learningCount: number;
	dueCount: number;
}

/** Zeros stay blank: only what waits is worth reading. */
export function CountColumns({
	newCount,
	learningCount,
	dueCount,
}: CountColumnsProps) {
	const cells = [
		{ label: "new", count: newCount, cls: FSRS_COLORS.new.textCls },
		{
			label: "learning",
			count: learningCount,
			cls: FSRS_COLORS.learning.textCls,
		},
		{ label: "due", count: dueCount, cls: FSRS_COLORS.review.textCls },
	];
	return (
		<span class="tr-counts">
			{cells.map(({ label, count, cls }) => (
				<span
					key={label}
					class={cls}
					title={count > 0 ? `${count} ${label}` : undefined}
				>
					{count > 0 ? count.toLocaleString("en-US") : ""}
				</span>
			))}
		</span>
	);
}

export function CountColumnsHeader({ rMode }: { rMode: boolean }) {
	return (
		<div class="tr-columns" aria-hidden="true">
			{rMode ? (
				<>
					<span class="tr-row__extra ep:w-20">Memory</span>
					<span class="tr-counts tr-counts--r-mode">
						<span>New</span>
						<span>Learn</span>
					</span>
					<span class="ep:w-11 ep:text-center">Reviews</span>
				</>
			) : (
				<span class="tr-counts">
					<span>New</span>
					<span>Learn</span>
					<span>Due</span>
				</span>
			)}
		</div>
	);
}
