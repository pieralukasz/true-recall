/**
 * Cards still open in the flashcard editor, addressable by the chat like saved
 * ones. An accepted edit goes into the open editor, never into the collection.
 */
export interface DraftCard {
	/** Read each time: the user can switch the type while the editor is open. */
	getNoteType(): { name: string; fields: readonly string[] };
	getFields(): Record<string, string>;
	applyFields(fields: Record<string, string>): void;
}

const PREFIX = "draft:";
const drafts = new Map<string, DraftCard>();

export function isDraftCardId(cardId: string): boolean {
	return cardId.startsWith(PREFIX);
}

/** Makes an open editor editable by the chat; call `unregister` when it closes. */
export function registerDraftCard(draft: DraftCard): {
	cardId: string;
	unregister: () => void;
} {
	const cardId = `${PREFIX}${crypto.randomUUID()}`;
	drafts.set(cardId, draft);
	return { cardId, unregister: () => drafts.delete(cardId) };
}

export function getDraftCard(cardId: string): DraftCard | null {
	return drafts.get(cardId) ?? null;
}

/** Every field of the note type, in order; a new card's empty ones included. */
export function readDraftFields(draft: DraftCard): Record<string, string> {
	const fields = draft.getFields();
	return Object.fromEntries(
		draft.getNoteType().fields.map((name) => [name, fields[name] ?? ""]),
	);
}
