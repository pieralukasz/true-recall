import type {
	AssistantContext,
	AssistantManifest,
	AssistantThread,
	AssistantThreadMessage,
	AssistantThreadRevision,
	AssistantThreadState,
} from "../../../ai/assistant/assistant.types";
import type { SqliteDatabase } from "../SqliteDatabase";

interface AssistantThreadRow {
	id: string;
	title: string;
	context_json: string;
	state: string;
	messages_json: string;
	manifest_json: string | null;
	revisions_json: string;
	revision: number;
	active_task_id: string | null;
	created_at: number;
	updated_at: number;
}

const SELECT = `SELECT id, title, context_json, state, messages_json,
	manifest_json, revisions_json, revision, active_task_id, created_at, updated_at
	FROM assistant_threads`;

function mapRow(row: AssistantThreadRow): AssistantThread {
	const thread: AssistantThread = {
		id: row.id,
		title: row.title,
		context: JSON.parse(row.context_json) as AssistantContext,
		state: row.state as AssistantThreadState,
		messages: JSON.parse(row.messages_json) as AssistantThreadMessage[],
		revisions: JSON.parse(row.revisions_json) as AssistantThreadRevision[],
		revision: row.revision,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
	};
	if (row.manifest_json) {
		thread.manifest = JSON.parse(row.manifest_json) as AssistantManifest;
	}
	if (row.active_task_id) thread.activeTaskId = row.active_task_id;
	return thread;
}

/** Conversations of the removed AI assistant; read once to move them into the chat. */
export class AssistantThreadActions {
	constructor(private db: SqliteDatabase) {}

	/** In the inbox, or left open without ever reaching it. */
	listOpen(): AssistantThread[] {
		return this.db
			.query<AssistantThreadRow>(
				`${SELECT} WHERE state != 'archived' ORDER BY updated_at DESC`,
			)
			.map(mapRow);
	}

	/** Closes the thread for good; the row itself is kept. */
	archive(id: string): void {
		this.db.run(`DELETE FROM assistant_tasks WHERE thread_id = ?`, [id]);
		this.db.run(
			`UPDATE assistant_threads SET state = 'archived' WHERE id = ?`,
			[id],
		);
	}
}
