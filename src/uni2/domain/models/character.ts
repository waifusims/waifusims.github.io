// Canonical UNI2 character roster. `CharacterId` is the string-valued domain
// id used everywhere in the app; `gameId` is the numeric id the game and the
// leaderboard dataset use. Convert at the data boundary with
// `characterIdFromGameId` / `gameIdFromCharacterId`, never by stringifying raw
// ids in UI code. Unknown ids resolve to undefined so callers can fall back to a
// placeholder instead of inventing a character. `name` is the display name and
// art filename in public/uni2/characters/{icons,full}/{name}.png; routing
// slugs are the lowercased names.
export enum CharacterId {
	Hyde = "hyde",
	Linne = "linne",
	Waldstein = "waldstein",
	Carmine = "carmine",
	Orie = "orie",
	Gordeau = "gordeau",
	Merkava = "merkava",
	Vatista = "vatista",
	Seth = "seth",
	Yuzuriha = "yuzuriha",
	Hilda = "hilda",
	Eltnum = "eltnum",
	Nanase = "nanase",
	Byakuya = "byakuya",
	Akatsuki = "akatsuki",
	Chaos = "chaos",
	Wagner = "wagner",
	Enkidu = "enkidu",
	Londrekia = "londrekia",
	Tsurugi = "tsurugi",
	Uzuki = "uzuki",
	Mika = "mika",
	Kaguya = "kaguya",
	Kuon = "kuon",
	Phonon = "phonon",
	Ogre = "ogre",
	Izumi = "izumi",
	Zohar = "zohar",
}

export const ALL_CHARACTER_IDS: CharacterId[] = Object.values(CharacterId);

export interface Character {
	id: CharacterId;
	name: string;
	// The game's numeric id. Only the dataset translation in the query layer
	// should read this.
	gameId: number;
}

// Roster in game-id order (0..27), matching the ids the game and the published
// datasets use.
export const CHARACTERS: Character[] = [
	{ id: CharacterId.Hyde, name: "Hyde", gameId: 0 },
	{ id: CharacterId.Linne, name: "Linne", gameId: 1 },
	{ id: CharacterId.Waldstein, name: "Waldstein", gameId: 2 },
	{ id: CharacterId.Carmine, name: "Carmine", gameId: 3 },
	{ id: CharacterId.Orie, name: "Orie", gameId: 4 },
	{ id: CharacterId.Gordeau, name: "Gordeau", gameId: 5 },
	{ id: CharacterId.Merkava, name: "Merkava", gameId: 6 },
	{ id: CharacterId.Vatista, name: "Vatista", gameId: 7 },
	{ id: CharacterId.Seth, name: "Seth", gameId: 8 },
	{ id: CharacterId.Yuzuriha, name: "Yuzuriha", gameId: 9 },
	{ id: CharacterId.Hilda, name: "Hilda", gameId: 10 },
	{ id: CharacterId.Eltnum, name: "Eltnum", gameId: 11 },
	{ id: CharacterId.Nanase, name: "Nanase", gameId: 12 },
	{ id: CharacterId.Byakuya, name: "Byakuya", gameId: 13 },
	{ id: CharacterId.Akatsuki, name: "Akatsuki", gameId: 14 },
	{ id: CharacterId.Chaos, name: "Chaos", gameId: 15 },
	{ id: CharacterId.Wagner, name: "Wagner", gameId: 16 },
	{ id: CharacterId.Enkidu, name: "Enkidu", gameId: 17 },
	{ id: CharacterId.Londrekia, name: "Londrekia", gameId: 18 },
	{ id: CharacterId.Tsurugi, name: "Tsurugi", gameId: 19 },
	{ id: CharacterId.Uzuki, name: "Uzuki", gameId: 20 },
	{ id: CharacterId.Mika, name: "Mika", gameId: 21 },
	{ id: CharacterId.Kaguya, name: "Kaguya", gameId: 22 },
	{ id: CharacterId.Kuon, name: "Kuon", gameId: 23 },
	{ id: CharacterId.Phonon, name: "Phonon", gameId: 24 },
	{ id: CharacterId.Ogre, name: "Ogre", gameId: 25 },
	{ id: CharacterId.Izumi, name: "Izumi", gameId: 26 },
	{ id: CharacterId.Zohar, name: "Zohar", gameId: 27 },
];

const BY_ID = new Map(CHARACTERS.map((c) => [c.id, c]));
const BY_GAME_ID = new Map(CHARACTERS.map((c) => [c.gameId, c]));
const BY_NAME = new Map(CHARACTERS.map((c) => [c.name.toLowerCase(), c]));

export function characterById(id: CharacterId): Character | undefined {
	return BY_ID.get(id);
}

export function characterIdFromGameId(
	gameId: number | string,
): CharacterId | undefined {
	const n =
		typeof gameId === "number"
			? gameId
			: gameId.trim() === ""
				? Number.NaN
				: Number(gameId);
	if (!Number.isFinite(n)) return undefined;
	return BY_GAME_ID.get(n)?.id;
}

export function gameIdFromCharacterId(id: CharacterId): number | undefined {
	return BY_ID.get(id)?.gameId;
}

// Permissive boundary helper: accepts a CharacterId, a game id (number or
// numeric string) or a display name ("Hyde"), because datasets and URLs still
// carry all three. Prefer the typed converters above where the shape is known.
export function characterIdFrom(
	value: string | number | null | undefined,
): CharacterId | undefined {
	if (value == null) return undefined;
	if (typeof value === "number") return characterIdFromGameId(value);
	const byId = BY_ID.get(value as CharacterId);
	if (byId) return byId.id;
	if (/^\d+$/.test(value)) return characterIdFromGameId(Number(value));
	return BY_NAME.get(value.toLowerCase())?.id;
}

export function getName(id: CharacterId): string | undefined {
	return BY_ID.get(id)?.name;
}

// Character art lives in public/uni2/characters: square portraits under
// icons/, full-body art under full/. Both are addressed by display name.
export function iconPath(id: CharacterId): string | undefined {
	const name = getName(id);
	return name === undefined ? undefined : `/uni2/characters/icons/${name}.png`;
}

export function fullArtPath(id: CharacterId): string | undefined {
	const name = getName(id);
	return name === undefined ? undefined : `/uni2/characters/full/${name}.png`;
}

// Tall character-select portrait (the in-game grid icon).
export function selectPath(id: CharacterId): string | undefined {
	const name = getName(id);
	return name === undefined ? undefined : `/uni2/characters/select/${name}.png`;
}


// Object.entries for maps keyed by CharacterId, without leaking the string
// index signature into UI code.
export function characterEntries<T>(
	record: Partial<Record<CharacterId, T>>,
): [CharacterId, T][] {
	return Object.entries(record) as [CharacterId, T][];
}
