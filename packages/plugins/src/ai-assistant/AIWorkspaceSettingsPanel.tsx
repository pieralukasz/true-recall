import { useState } from "preact/hooks";

import { FormCard } from "@true-recall/obsidian/components";
import { t } from "@true-recall/obsidian/i18n";

import { AIGenerationSettingsPanel } from "../ai-generation/AIGenerationSettingsPanel";
import { CardPolishSettingsPanel } from "../card-polish";
import type { PluginSettingsProps } from "../types";
import { AssistantSettingsPanel } from "./AssistantSettingsPanel";

type WorkspaceSection = "assistant" | "generate" | "improve";

const WORKSPACE_SECTIONS: { id: WorkspaceSection; label: string }[] = [
	{
		id: "assistant",
		get label() {
			return t("Chat");
		},
	},
	{
		id: "generate",
		get label() {
			return t("Generate cards");
		},
	},
	{
		id: "improve",
		get label() {
			return t("Improve cards");
		},
	},
];

export function AIWorkspaceSettingsPanel(props: PluginSettingsProps) {
	const [activeSection, setActiveSection] =
		useState<WorkspaceSection>("assistant");

	return (
		<div class="ep:flex ep:flex-col ep:gap-4">
			<div
				class="tr-ai-workspace-nav"
				role="group"
				aria-label={t("AI settings")}
			>
				{WORKSPACE_SECTIONS.map((section) => (
					<button
						key={section.id}
						type="button"
						class={activeSection === section.id ? "is-active" : undefined}
						aria-pressed={activeSection === section.id}
						onClick={() => setActiveSection(section.id)}
					>
						{section.label}
					</button>
				))}
			</div>
			<div hidden={activeSection !== "assistant"}>
				<FormCard
					title={t("Chat")}
					description={t(
						"Questions about your notes and cards, and saved quick actions.",
					)}
				>
					<AssistantSettingsPanel {...props} />
				</FormCard>
			</div>
			<div hidden={activeSection !== "generate"}>
				<FormCard
					title={t("Generate cards")}
					description={t(
						"Presets that turn notes and selections into new flashcards.",
					)}
				>
					<AIGenerationSettingsPanel {...props} />
				</FormCard>
			</div>
			<div hidden={activeSection !== "improve"}>
				<FormCard
					title={t("Improve existing cards")}
					description={t(
						"Presets that rewrite, complete, or split a flashcard.",
					)}
				>
					<CardPolishSettingsPanel {...props} />
				</FormCard>
			</div>
		</div>
	);
}
