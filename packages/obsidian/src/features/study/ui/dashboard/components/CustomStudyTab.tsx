import type { TemporaryCustomStudyDeck } from "@true-recall/core/types";

import { CustomStudySessionRow } from "./CustomStudySessionRow";

interface CustomStudyTabProps {
	decks: readonly TemporaryCustomStudyDeck[];
}

export function CustomStudyTab({ decks }: CustomStudyTabProps) {
	return (
		<section class="ep:flex ep:flex-col">
			{decks.length === 0 ? (
				<div class="tr-library__empty">No custom study sessions yet.</div>
			) : (
				<div class="tr-today__bleed">
					{decks.map((deck) => (
						<CustomStudySessionRow key={deck.id} deck={deck} />
					))}
				</div>
			)}
		</section>
	);
}
