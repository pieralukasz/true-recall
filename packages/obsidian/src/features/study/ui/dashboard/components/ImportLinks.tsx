import { Clickable } from "@true-recall/obsidian/components";
import { usePlugin } from "@true-recall/obsidian/preact";
import { isMobile } from "@true-recall/obsidian/utils/platform";

const ANKI_SHARED_DECKS_URL = "https://ankiweb.net/shared/decks";

/** Where more cards come from. Importing a file needs a desktop. */
export function ImportLinks() {
	const plugin = usePlugin();
	if (isMobile()) return null;
	return (
		<div class="tr-today__footer">
			<Clickable
				class="tr-today__link"
				onClick={() => void plugin.importAnki()}
			>
				Import an Anki file
			</Clickable>
			<Clickable
				class="tr-today__link"
				onClick={() => window.open(ANKI_SHARED_DECKS_URL, "_blank")}
			>
				Browse shared decks
			</Clickable>
		</div>
	);
}
