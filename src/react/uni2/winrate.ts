// Win rate as a one-decimal percentage, or an em dash when there is no
// match sample. `wins` is absent from the dataset when it is zero, so a
// missing value with matches played means no wins, not unknown.
export function winrate(
	matches: number | null | undefined,
	wins: number | null | undefined,
): string {
	if (!matches) return "—";
	return `${(((wins ?? 0) / matches) * 100).toFixed(1)}%`;
}
