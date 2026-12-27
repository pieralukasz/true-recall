/** Maps the two preconditions into the wand button's disabled state and tooltip. */
export function deriveAIWandState(input: {
	hasSourceNote: boolean;
	aiAvailable: boolean;
}): { disabled: boolean; title: string } {
	if (!input.hasSourceNote) {
		return { disabled: true, title: "Select a source note first" };
	}
	if (!input.aiAvailable) {
		return {
			disabled: true,
			title: "Set up AI in the plugin settings",
		};
	}
	return { disabled: false, title: "Ask AI about this card" };
}
