// Board path segments for /uni2/leaderboards/<slug>/. Pure module — imported
// by server pages (static route generation) as well as client code.

import {
	CHARACTERS,
	characterById,
	characterIdFrom,
	type CharacterId,
} from "#src/uni2/domain/models/character";

export const BOARD_SLUGS: string[] = [
	"players",
	"overall",
	...CHARACTERS.map((c) => c.name.toLowerCase()),
];

export type BoardView = "player" | "overall" | CharacterId;

export function viewToSlug(view: BoardView): string {
	if (view === "player") return "players";
	if (view === "overall") return "overall";
	return characterById(view)?.name.toLowerCase() ?? "overall";
}

export function slugToView(slug: string): BoardView | null {
	if (slug === "players") return "player";
	if (slug === "overall") return "overall";
	return characterIdFrom(slug) ?? null;
}

// Human label for a slug, used for page titles.
export function slugToLabel(slug: string): string {
	const view = slugToView(slug);
	if (view === null) return "IR Rankings";
	if (view === "player") return "Player Rankings";
	if (view === "overall") return "All Character Rankings";
	return characterById(view)?.name ?? "IR Rankings";
}

// Document title for a board slug — set client-side (virtual pages carry no
// prerendered metadata).
export function slugToTitle(slug: string): string {
	if (slug === "players") return "UNI2 Player Rankings";
	if (slug === "overall") return "UNI2 All Character Rankings";
	return `UNI2 ${slugToLabel(slug)} IR Rankings`;
}

// Legacy ?board= query value from old /uni2/ir/?board= links -> path slug.
export function legacyQueryToSlug(board: string | null): string {
	if (board === "player") return "players";
	if (!board || board === "overall") return "overall";
	const id = characterIdFrom(board);
	return id === undefined ? "overall" : viewToSlug(id);
}
