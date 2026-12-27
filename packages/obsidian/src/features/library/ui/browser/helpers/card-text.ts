import { stripMarkdownSyntax } from "@true-recall/core/utils";

const MS_PER_DAY = 86_400_000;

const MATH_SYMBOLS: Record<string, string> = {
	alpha: "α",
	beta: "β",
	gamma: "γ",
	delta: "δ",
	Delta: "Δ",
	epsilon: "ε",
	varepsilon: "ε",
	eta: "η",
	theta: "θ",
	lambda: "λ",
	mu: "μ",
	pi: "π",
	rho: "ρ",
	sigma: "σ",
	tau: "τ",
	varphi: "φ",
	phi: "φ",
	Phi: "Φ",
	omega: "ω",
	Omega: "Ω",
	cdot: "·",
	times: "×",
	approx: "≈",
	neq: "≠",
	leq: "≤",
	geq: "≥",
	pm: "±",
	infty: "∞",
	to: "→",
	rightarrow: "→",
};

/** Simple formulas as text; a list row has no room to typeset them. */
function plainMath(formula: string): string {
	return formula
		.replace(/\\(?:text|mathrm|mathbf|operatorname)\{([^{}]*)\}/g, "$1")
		.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, "$1/$2")
		.replace(/\\sqrt\{([^{}]*)\}/g, "√($1)")
		.replace(/\\([a-zA-Z]+)( ?)/g, (command, name: string, space: string) => {
			const symbol = MATH_SYMBOLS[name];
			if (!symbol) return command;
			// The space only ends the name of a letter; around a sign it stays.
			return /\p{L}/u.test(symbol) ? symbol : symbol + space;
		})
		.replace(/[_^]\{([^{}]*)\}/g, "$1")
		.replace(/\\[,;! ]/g, " ");
}

const EMBED = /!\[\[([^\]|]+)|!\[[^\]]*\]\(([^)\s]+)/;

/** A question or an answer on one line; the file name if it is only a picture. */
export function cardLine(markdown: string): string {
	const withMath = markdown
		.replace(/\$\$([\s\S]+?)\$\$/g, (_, formula: string) => plainMath(formula))
		.replace(/\$([^$\n]*[\\_^][^$\n]*)\$/g, (_, formula: string) =>
			plainMath(formula),
		);
	const line = stripMarkdownSyntax(withMath).replace(/\s+/g, " ").trim();
	if (line) return line;
	const embed = EMBED.exec(markdown);
	return (embed?.[1] ?? embed?.[2] ?? "").split("/").at(-1) ?? "";
}

function unit(count: number, name: string): string {
	return `${count} ${name}`;
}

/** Whole units, short enough for a narrow column: "12 days", "4 mo", "2.5 yr". */
export function shortDuration(days: number): string {
	if (days <= 0) return "–";
	if (days < 1) return unit(Math.max(1, Math.round(days * 24)), "h");
	const whole = Math.round(days);
	if (whole < 31) return unit(whole, whole === 1 ? "day" : "days");
	if (whole < 365) return unit(Math.round(whole / 30), "mo");
	return unit(Number((days / 365).toFixed(1)), "yr");
}

/** "in 12 days", "4 mo ago", and for today the time that is left. */
export function relativeDate(iso: string, now = new Date()): string {
	const ms = new Date(iso).getTime() - now.getTime();
	const days = Math.abs(ms) / MS_PER_DAY;
	if (Math.abs(ms) < 60_000) return "now";
	const length =
		days < 1 / 24
			? unit(Math.round(days * 24 * 60), "min")
			: shortDuration(days);
	return ms < 0 ? `${length} ago` : `in ${length}`;
}
