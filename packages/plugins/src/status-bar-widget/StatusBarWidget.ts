import { effect } from "@preact/signals";

import { DEFAULT_SETTINGS } from "@true-recall/core/constants";
import type { FlashcardManager } from "@true-recall/core/flashcard/flashcard.service";
import type {
	CardSchedulingMeta,
	TrueRecallSettings,
} from "@true-recall/core/types";

import { getDataLayer, Q } from "@true-recall/obsidian/data";
import {
	computeTodayState,
	type TodayServices,
} from "@true-recall/obsidian/features/study/services/today-state";
import { FSRS_COLORS } from "@true-recall/obsidian/helpers/fsrs-colors";

const DOT = " \u00B7 ";

export class StatusBarWidget {
	private disposer: (() => void) | null = null;

	constructor(
		private el: HTMLElement,
		_flashcardManager: FlashcardManager,
		private onClickDue: () => void,
		private getEnabled: () => boolean,
		private services: Omit<TodayServices, "settings">,
	) {
		this.el.addClass("true-recall-status-bar");
		this.el.setCssStyles({ cursor: "pointer", order: "999" });
		this.el.addEventListener("click", this.onClickDue);
	}

	start(): void {
		const dl = getDataLayer();
		const allMetaSig = dl.signal(Q.ALL_META);
		const settingsSig = dl.signal(Q.SETTINGS);
		const archivedSig = dl.signal(Q.ARCHIVED_UIDS);
		const aiPendingSig = dl.signal(Q.AI_PENDING);
		this.disposer = effect(() => {
			void allMetaSig?.value;
			void settingsSig?.value;
			void archivedSig?.value;
			void aiPendingSig?.value;
			this.render();
		});
	}

	private render(): void {
		if (!this.getEnabled()) {
			this.el.empty();
			return;
		}

		const settings =
			getDataLayer().get<TrueRecallSettings>(Q.SETTINGS) ?? DEFAULT_SETTINGS;
		const global = this.countToday(settings);

		interface Part {
			text: string;
			cssVar: string;
		}
		const parts: Part[] = [];

		if (global.newCount > 0) {
			parts.push({
				text: `${global.newCount} new`,
				cssVar: FSRS_COLORS.new.cssVar,
			});
		}
		if (global.learning > 0) {
			parts.push({
				text: `${global.learning} lrn`,
				cssVar: FSRS_COLORS.learning.cssVar,
			});
		}
		// R-Mode has no due date, so a persistent "N due" in the status bar would
		// reintroduce the exact counter the mode exists to remove.
		if (global.dueToday > 0 && !settings.rMode?.enabled) {
			parts.push({
				text: `${global.dueToday} due`,
				cssVar: FSRS_COLORS.review.cssVar,
			});
		}

		if (parts.length === 0 && global.dueToday > 0) {
			parts.push({
				text: "Ready to review",
				cssVar: FSRS_COLORS.review.cssVar,
			});
		}

		const aiPending = getDataLayer().get<number>(Q.AI_PENDING) ?? 0;
		if (aiPending > 0) {
			parts.push({ text: `${aiPending} AI`, cssVar: "--color-accent" });
		}

		this.el.empty();

		if (parts.length === 0) {
			this.el.createSpan({
				text: "\u2713 All done",
				cls: "true-recall-status-done",
			});
			return;
		}

		parts.forEach((part, i) => {
			if (i > 0) {
				this.el.createSpan({
					text: DOT,
					cls: "true-recall-status-dot",
				});
			}
			const span = this.el.createSpan({ text: part.text });
			span.style.setProperty("color", `var(${part.cssVar})`);
		});
	}

	/** The same numbers the Today screen starts with. */
	private countToday(settings: TrueRecallSettings): {
		dueToday: number;
		newCount: number;
		learning: number;
	} {
		const dl = getDataLayer();
		const allMeta = dl.get<Map<string, CardSchedulingMeta>>(Q.ALL_META);
		const archived =
			dl.get<ReadonlySet<string>>(Q.ARCHIVED_UIDS) ?? new Set<string>();
		const { queue } = computeTodayState(
			[...(allMeta?.values() ?? [])],
			archived,
			{ ...this.services, settings },
		);
		return {
			dueToday: queue.due,
			newCount: queue.new,
			learning: queue.learning,
		};
	}

	dispose(): void {
		this.disposer?.();
		this.el.removeEventListener("click", this.onClickDue);
		// Remove the status bar item so re-activation (plugin toggled off and
		// on again without a restart) doesn't leave a duplicate behind.
		this.el.remove();
	}
}
