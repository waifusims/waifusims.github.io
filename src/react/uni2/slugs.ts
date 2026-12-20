// Board path segments for /uni2/leaderboards/<slug>/. Pure module — imported
// by server pages (static route generation) as well as client code.

// Character roster for routing. The dataset is authoritative at runtime;
// this is only the stable id<->slug mapping used to build paths.
const CHARACTERS = [
	{ id: 0, name: "Hyde" },
	{ id: 1, name: "Linne" },
	{ id: 2, name: "Waldstein" },
	{ id: 3, name: "Carmine" },
	{ id: 4, name: "Orie" },
	{ id: 5, name: "Gordeau" },
	{ id: 6, name: "Merkava" },
	{ id: 7, name: "Vatista" },
	{ id: 8, name: "Seth" },
	{ id: 9, name: "Yuzuriha" },
	{ id: 10, name: "Hilda" },
	{ id: 11, name: "Eltnum" },
	{ id: 12, name: "Nanase" },
	{ id: 13, name: "Byakuya" },
	{ id: 14, name: "Akatsuki" },
	{ id: 15, name: "Chaos" },
	{ id: 16, name: "Wagner" },
	{ id: 17, name: "Enkidu" },
	{ id: 18, name: "Londrekia" },
	{ id: 19, name: "Tsurugi" },
	{ id: 20, name: "Uzuki" },
	{ id: 21, name: "Mika" },
	{ id: 22, name: "Kaguya" },
	{ id: 23, name: "Kuon" },
	{ id: 24, name: "Phonon" },
	{ id: 25, name: "Ogre" },
	{ id: 26, name: "Izumi" },
	{ id: 27, name: "Zohar" },
];

export const BOARD_SLUGS: string[] = [
	"players",
	"overall",
	...CHARACTERS.map((c) => c.name.toLowerCase()),
];

export type BoardView = "player" | "overall" | number;

export function viewToSlug(view: BoardView): string {
	if (view === "player") return "players";
	if (view === "overall") return "overall";
	return (CHARACTERS.find((c) => c.id === view)?.name ?? "").toLowerCase();
}

export function slugToView(slug: string): BoardView | null {
	if (slug === "players") return "player";
	if (slug === "overall") return "overall";
	const c = CHARACTERS.find((ch) => ch.name.toLowerCase() === slug);
	return c ? c.id : null;
}

// Human label for a slug, used for page titles.
export function slugToLabel(slug: string): string {
	const view = slugToView(slug);
	if (view === "player") return "Player Rankings";
	if (view === "overall") return "All Character Rankings";
	return CHARACTERS.find((c) => c.id === view)?.name ?? "IR Rankings";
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
	const c = CHARACTERS.find(
		(ch) => ch.name.toLowerCase() === board.toLowerCase(),
	);
	return c ? c.name.toLowerCase() : "overall";
}
