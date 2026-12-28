import type { ComponentChildren } from "preact";

import { STATE_NAMES } from "../helpers/card-state";
import type { StateFilterValue } from "../types";

const HALF = <path class="is-filled" d="M7 3.6a3.4 3.4 0 0 1 0 6.8Z" />;

const INSIDE: Record<StateFilterValue, ComponentChildren> = {
	new: null,
	learning: HALF,
	relearning: HALF,
	review: <circle class="is-filled" cx="7" cy="7" r="2.9" />,
	suspended: <path d="M5.6 5v4M8.4 5v4" />,
	buried: <path d="M7 4.6v4.6M5.2 7.4 7 9.2l1.8-1.8" />,
};

/** A small ring: dashed for new, half full while learning, full in review. */
export function StateMark({ state }: { state: StateFilterValue }) {
	return (
		<svg
			class="tr-state-mark"
			data-state={state}
			viewBox="0 0 14 14"
			role="img"
			aria-label={STATE_NAMES[state]}
		>
			<title>{STATE_NAMES[state]}</title>
			<circle class="tr-state-mark__ring" cx="7" cy="7" r="5.6" />
			{INSIDE[state]}
		</svg>
	);
}
