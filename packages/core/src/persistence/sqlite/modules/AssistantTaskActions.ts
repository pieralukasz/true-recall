import type {
	AssistantContext,
	AssistantManifest,
	AssistantTask,
	AssistantTaskStatus,
} from "../../../ai/assistant/assistant.types";
import type { SqliteDatabase } from "../SqliteDatabase";

interface AssistantTaskRow {
	id: string;
	thread_id: string | null;
	instruction: string;
	preset_id: string | null;
	context_json: string;
	status: string;
	result_manifest_json: string | null;
	error: string | null;
	created_at: number;
	finished_at: number | null;
}

function mapRow(row: AssistantTaskRow): AssistantTask {
	const task: AssistantTask = {
		id: row.id,
		instruction: row.instruction,
		context: JSON.parse(row.context_json) as AssistantContext,
		status: row.status as AssistantTaskStatus,
		createdAt: row.created_at,
	};
	if (row.thread_id) task.threadId = row.thread_id;
	if (row.preset_id) task.presetId = row.preset_id;
	if (row.result_manifest_json) {
		task.manifest = JSON.parse(row.result_manifest_json) as AssistantManifest;
	}
	if (row.error) task.error = row.error;
	if (row.finished_at !== null) task.finishedAt = row.finished_at;
	return task;
}

const SELECT = `SELECT id, thread_id, instruction, preset_id, context_json, status,
	result_manifest_json, error, created_at, finished_at FROM assistant_tasks`;

/** Tasks of the removed AI assistant that predate its conversations. */
export class AssistantTaskActions {
	constructor(private db: SqliteDatabase) {}

	listFinishedIdsWithoutThread(): string[] {
		return this.db
			.query<{ id: string }>(
				`SELECT id FROM assistant_tasks WHERE thread_id IS NULL AND status = 'done' ORDER BY created_at DESC`,
			)
			.map((row) => row.id);
	}

	/** Throws when the stored JSON is damaged. */
	getById(id: string): AssistantTask | null {
		const row = this.db.get<AssistantTaskRow>(`${SELECT} WHERE id = ?`, [id]);
		return row ? mapRow(row) : null;
	}

	/** Takes the task out of the list above; the row itself is kept. */
	archive(id: string): void {
		this.db.run(`UPDATE assistant_tasks SET status = 'archived' WHERE id = ?`, [
			id,
		]);
	}
}
