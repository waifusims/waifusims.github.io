// Board path segments for /uni2/rankings/<slug>/. Pure module — imported
// by server pages (static route generation) as well as client code.
// Per-character views live on their own pages, so the Rankings page only has
// the pooled and player boards.

export const BOARD_SLUGS: string[] = ["players", "overall"];

export type BoardView = "player" | "overall";

export function viewToSlug(view: BoardView): string {
	return view === "player" ? "players" : "overall";
}

export function slugToView(slug: string): BoardView | null {
	if (slug === "players") return "player";
	if (slug === "overall") return "overall";
	return null;
}

// Human label for a slug, used for page titles.
export function slugToLabel(slug: string): string {
	const view = slugToView(slug);
	if (view === "player") return "Player Rankings";
	if (view === "overall") return "All Character Rankings";
	return "IR Rankings";
}

// Document title for a board slug — set client-side (virtual pages carry no
// prerendered metadata).
export function slugToTitle(slug: string): string {
	if (slug === "players") return "UNI2 Player Rankings";
	if (slug === "overall") return "UNI2 All Character Rankings";
	return `UNI2 ${slugToLabel(slug)} IR Rankings`;
}
