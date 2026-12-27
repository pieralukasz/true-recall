import { useCallback, useEffect, useRef } from "preact/hooks";

import { AiChatModal } from "@true-recall/obsidian/features/ai-chat/AiChatModal";
import { shorten } from "@true-recall/obsidian/features/ai-chat/engine/chat-context";
import { registerDraftCard } from "@true-recall/obsidian/features/ai-chat/engine/draft-cards";
import { isAiChatAvailable } from "@true-recall/obsidian/features/ai-chat/open-ai-chat";

import { deriveAIWandState } from "../ai-wand-state";
import type { QuickNoteEditor } from "./useQuickNoteEditor";

/** The wand opens the AI chat about this card; an accepted edit fills the open editor. */
export function useQuickNoteAI(editor: QuickNoteEditor) {
	const { plugin, sourceNoteFile, noteType, stateRef, edit } = editor;
	const draftIdRef = useRef<string | null>(null);

	useEffect(() => {
		if (!noteType) return;
		const { cardId, unregister } = registerDraftCard({
			noteType,
			getFields: () => stateRef.current.fields,
			applyFields: (next) =>
				edit({
					type: "fields",
					fields: { ...stateRef.current.fields, ...next },
				}),
		});
		draftIdRef.current = cardId;
		return () => {
			draftIdRef.current = null;
			unregister();
		};
	}, [noteType, stateRef, edit]);

	const { disabled: aiDisabled, title: aiTitle } = deriveAIWandState({
		hasSourceNote: !!sourceNoteFile,
		aiAvailable: isAiChatAvailable(plugin),
	});

	const openAI = useCallback(() => {
		const controller = plugin.aiChat;
		const cardId = draftIdRef.current;
		if (aiDisabled || !controller || !cardId || !sourceNoteFile) return;
		const [question = ""] = Object.values(stateRef.current.fields);
		void controller
			.start({
				context: {
					card: { id: cardId, label: shorten(question, 60) || "New card" },
					note: { path: sourceNoteFile.path, title: sourceNoteFile.basename },
				},
				reveal: false,
			})
			.then((session) => {
				controller.open(session.id);
				new AiChatModal(plugin, controller).open();
			});
	}, [aiDisabled, plugin, sourceNoteFile, stateRef]);

	return { aiDisabled, aiTitle, openAI };
}
