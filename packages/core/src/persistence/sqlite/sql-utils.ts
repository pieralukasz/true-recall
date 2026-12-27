export function sqlPlaceholders(count: number): string {
	return Array.from({ length: count }, () => "?").join(",");
}

/**
 * Condition that keeps custom-study previews out of scheduling and statistics:
 * a preview is a look at the card, not a review. Null is a review logged
 * before the column existed.
 */
export function notPreviewSql(alias?: string): string {
	const column = alias ? `${alias}.review_kind` : "review_kind";
	return `(${column} IS NULL OR ${column} != 'preview')`;
}
