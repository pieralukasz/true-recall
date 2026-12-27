import type { CardMaturityBreakdown } from "@true-recall/core/types";

const GROUPS: readonly {
	key: keyof CardMaturityBreakdown;
	name: string;
	meaning: string;
}[] = [
	{
		key: "mature",
		name: "Mature",
		meaning: "come back after 3 weeks or more",
	},
	{ key: "young", name: "Young", meaning: "come back sooner" },
	{ key: "learning", name: "Learning", meaning: "in the first steps" },
	{ key: "new", name: "New", meaning: "not studied yet" },
	{ key: "suspended", name: "Suspended", meaning: "never come back" },
	{ key: "buried", name: "Buried", meaning: "back in a day or so" },
];

/** All cards by how far along they are. */
export function CardsSection({
	maturity,
	total,
}: {
	maturity: CardMaturityBreakdown;
	total: number;
}) {
	const groups = GROUPS.filter(({ key }) => maturity[key] > 0);
	const largest = Math.max(1, ...groups.map(({ key }) => maturity[key]));
	return (
		<section class="tr-page__section">
			<div class="tr-page__row">
				<h2 class="tr-page__heading">Cards</h2>
				<span class="tr-page__meta">
					{total.toLocaleString("en-US")} in total
				</span>
			</div>
			<div class="tr-page__list">
				{groups.map(({ key, name, meaning }) => (
					<div key={key} class="tr-stat-row">
						<span class="tr-row__main">
							<span class="tr-row__name">{name}</span>
							<span class="tr-row__meta">{meaning}</span>
						</span>
						<span class="tr-row__share" aria-hidden="true">
							<span style={{ width: `${(maturity[key] / largest) * 100}%` }} />
						</span>
						<span class="tr-row__count">
							{maturity[key].toLocaleString("en-US")}
						</span>
					</div>
				))}
			</div>
		</section>
	);
}
