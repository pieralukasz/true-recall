import { formatEstimatedTime } from "@true-recall/core/helpers/time-estimate";
import { reviewMinutes } from "@true-recall/core/services/review/catch-up-plan";

import { ActionButton } from "@true-recall/obsidian/components";
import type { TodayState } from "@true-recall/obsidian/features/study/services/today-state";
import { usePlugin } from "@true-recall/obsidian/preact";
import { openQuickNoteEditor } from "@true-recall/obsidian/views/modal-window/open-quick-note-editor";

export function countLabel(count: number, noun: string): string {
	return `${count.toLocaleString("en-US")} ${noun}${count === 1 ? "" : "s"}`;
}

interface TodayPanelProps {
	today: TodayState;
	queue: { due: number; new: number; learning: number };
	/** Estimate for a normal session, new and learning cards included. */
	estimatedMinutes: number;
	studied: { cards: number; minutes: number; remembered: number };
	dueTomorrow: number;
	hasCards: boolean;
}

/** The one thing to do now: start, stop for today, or make the first card. */
export function TodayPanel(props: TodayPanelProps) {
	if (!props.hasCards) return <FirstCard />;
	return props.today.total > 0 ? (
		<ReadyToStart {...props} />
	) : (
		<DoneForToday {...props} />
	);
}

function Heading({ title, children }: { title: string; children: string }) {
	const date = new Date().toLocaleDateString("en-US", {
		weekday: "long",
		month: "long",
		day: "numeric",
	});
	return (
		<>
			<p class="tr-today__date">{date}</p>
			<h1 class="tr-today__title">{title}</h1>
			{children ? <p class="tr-today__text">{children}</p> : null}
		</>
	);
}

function ReadyToStart({ today, queue, estimatedMinutes }: TodayPanelProps) {
	const plugin = usePlugin();
	const isShare = today.session.mode === "catch_up";
	const minutes = isShare ? reviewMinutes(today.total) : estimatedMinutes;
	const parts = [
		queue.learning > 0 ? `${queue.learning} in learning` : "",
		queue.due > 0 ? `${queue.due.toLocaleString("en-US")} to review` : "",
		queue.new > 0 ? `${queue.new} new` : "",
	].filter(Boolean);

	return (
		<section class="tr-today__main">
			<Heading
				title={`${countLabel(today.total, "card")}, about ${formatEstimatedTime(minutes)}`}
			>
				{isShare
					? "The cards you remember best come first. New cards wait until you catch up."
					: `${parts.join(", ")}.`}
			</Heading>
			<div class="tr-today__actions">
				<ActionButton
					label="Start review"
					variant="primary"
					size="lg"
					onClick={() => void plugin.startReview(today.session)}
				/>
				<ActionButton
					label="Custom study"
					variant="ghost"
					size="lg"
					onClick={() => void plugin.openCustomStudyModal()}
				/>
			</div>
		</section>
	);
}

function DoneForToday({ today, studied, dueTomorrow }: TodayPanelProps) {
	const plugin = usePlugin();
	const { plan } = today;
	const done =
		studied.cards > 0
			? `${countLabel(studied.cards, "card")} in ${formatEstimatedTime(studied.minutes)}, ${studied.remembered} remembered. `
			: "";
	const next = plan
		? ""
		: `${dueTomorrow.toLocaleString("en-US")} due tomorrow.`;

	return (
		<section class="tr-today__main">
			<Heading
				title={studied.cards > 0 ? "Done for today" : "Nothing due today"}
			>
				{`${done}${next}`.trim()}
			</Heading>
			<div class="tr-today__actions">
				{plan ? (
					<ActionButton
						label="Review more"
						variant="secondary"
						size="lg"
						onClick={() =>
							void plugin.startReview({
								mode: "catch_up",
								cardLimit: plan.perDay,
							})
						}
					/>
				) : (
					<ActionButton
						label="Custom study"
						variant="secondary"
						size="lg"
						onClick={() => void plugin.openCustomStudyModal()}
					/>
				)}
				<ActionButton
					label="Add cards"
					variant="ghost"
					size="lg"
					onClick={() => void openQuickNoteEditor(plugin, { mode: "add" })}
				/>
			</div>
		</section>
	);
}

function FirstCard() {
	const plugin = usePlugin();
	return (
		<section class="tr-today__main">
			<h1 class="tr-today__title">Make your first card</h1>
			<p class="tr-today__text">
				Open a note and add a card for something worth remembering. It comes
				back for review just before you would forget it.
			</p>
			<div class="tr-today__actions">
				<ActionButton
					label="Add a card"
					variant="primary"
					size="lg"
					onClick={() => void openQuickNoteEditor(plugin, { mode: "add" })}
				/>
				<ActionButton
					label="Import from Anki"
					variant="ghost"
					size="lg"
					onClick={() => void plugin.importAnki()}
				/>
			</div>
		</section>
	);
}
