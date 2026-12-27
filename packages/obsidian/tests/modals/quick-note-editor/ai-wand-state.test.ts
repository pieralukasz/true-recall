import { describe, expect, it } from "vitest";

import { deriveAIWandState } from "../../../src/modals/study/quick-note-editor/ai-wand-state";

describe("deriveAIWandState", () => {
	it.each([
		[false, true, true],
		[true, false, true],
		[false, false, true],
		[true, true, false],
	])(
		"source note %s, AI %s -> disabled %s",
		(hasSourceNote, aiAvailable, disabled) => {
			expect(deriveAIWandState({ hasSourceNote, aiAvailable }).disabled).toBe(
				disabled,
			);
		},
	);
});
