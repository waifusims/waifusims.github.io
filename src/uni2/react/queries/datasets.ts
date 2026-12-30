import {
	characterIdFrom,
	characterIdFromGameId,
	type CharacterId,
} from "#src/uni2/domain/models/character";
import type {
	ActiveSummary,
	ActivityMap,
	AggregatesData,
	CharacterMatchupCell,
	CharacterMatchupMap,
	IrCharacterBoard,
	IrHistogram,
	IrPlayer,
	IrProfile,
	LeaderboardsData,
	ProfileCharacterStats,
	ProfilesData,
	RipData,
	RipPlayerEntry,
} from "#src/uni2/domain/models/data";

export type RawIrPlayer = Omit<IrPlayer, "char_id"> & {
	char_id: number | null;
};

export type RawIrCharacterBoard = Omit<IrCharacterBoard, "id" | "rows"> & {
	id: number;
	rows: RawIrPlayer[];
};

export interface RawProfileCharacterStats {
	games?: number;
	matches?: number;
	wins?: number;
}

export interface RawIrProfile {
	updated?: number;
	u?: number;
	last_game?: number[];
	m?: number[];
	games?: number;
	matches?: number;
	wins?: number;
	characters?: Record<string, RawProfileCharacterStats>;
	cm?: Record<string, number>;
	cw?: Record<string, number>;
}

export interface RawMatchupCell {
	games?: number;
	wins?: number;
}

export type RawMatchupMap = Record<string, Record<string, RawMatchupCell>>;

export type RawIrHistogram = Omit<IrHistogram, "chars"> & {
	chars: Record<string, number[]>;
};

export type RawActiveSummary = Omit<ActiveSummary, "chars"> & {
	chars: Record<string, number>;
};

export type RawRipPlayerEntry = Omit<RipPlayerEntry, "c"> & {
	c: Record<string, [number, number]>;
};

export type RawRipData = Omit<
	RipData,
	"chars" | "player_tail" | "combined_tail" | "players"
> & {
	chars: Record<string, [string, number, number][]>;
	player_tail: [string, number, number, number | null][];
	combined_tail: [string, number, number, number][];
	players: Record<string, RawRipPlayerEntry>;
};

export type RawActivityMap = Record<
	string,
	{ o?: number; [charId: string]: number | undefined }
>;

export type RawLeaderboardsData = Omit<
	LeaderboardsData,
	"characters" | "overall" | "combined" | "histogram" | "rip" | "activity"
> & {
	characters: RawIrCharacterBoard[];
	overall: Omit<LeaderboardsData["overall"], "rows"> & { rows: RawIrPlayer[] };
	combined: RawIrPlayer[];
	histogram: RawIrHistogram;
	rip: RawRipData;
	activity: RawActivityMap;
};

export type RawProfilesData = Omit<
	ProfilesData,
	"profiles" | "active" | "active_histogram"
> & {
	profiles?: Record<string, RawIrProfile>;
	active?: RawActiveSummary;
	active_histogram?: RawIrHistogram;
};

export interface RawAggregateCharacter {
	id: string | number;
	name: string;
	players: number;
	ir: number;
	matches?: number;
	games?: number;
	wins?: number;
	games_ir?: number;
	ir_wins?: number;
}

export type RawAggregatesData = Omit<
	AggregatesData,
	"characters" | "matchups"
> & {
	characters: RawAggregateCharacter[];
	matchups?: RawMatchupMap;
};

function characterId(gameId: number | null | undefined): CharacterId | null {
	if (gameId == null) return null;
	return characterIdFromGameId(gameId) ?? null;
}

function characterIdRecord<T>(
	raw: Record<string, T>,
): Partial<Record<CharacterId, T>> {
	const out: Partial<Record<CharacterId, T>> = {};
	for (const [key, value] of Object.entries(raw)) {
		const id = characterIdFrom(key);
		if (id !== undefined) out[id] = value;
	}
	return out;
}

function translateMatchupMap(
	raw: RawMatchupMap | undefined,
): CharacterMatchupMap {
	const out: CharacterMatchupMap = {};
	for (const [ownKey, opponents] of Object.entries(raw ?? {})) {
		const own = characterIdFrom(ownKey);
		if (own === undefined || !opponents || typeof opponents !== "object")
			continue;
		const row: Partial<Record<CharacterId, CharacterMatchupCell>> = {};
		for (const [oppKey, rawCell] of Object.entries(opponents)) {
			const opp = characterIdFrom(oppKey);
			if (opp === undefined || !rawCell) continue;
			const games = Number(rawCell.games ?? 0);
			const wins = Number(rawCell.wins ?? 0);
			if (games > 0 || wins > 0) row[opp] = { games, wins };
		}
		if (Object.keys(row).length > 0) out[own] = row;
	}
	return out;
}

function translateProfile(raw: RawIrProfile): IrProfile {
	let characters: Partial<Record<CharacterId, ProfileCharacterStats>> | undefined;
	if (raw.characters) {
		characters = {};
		for (const [key, cell] of Object.entries(raw.characters)) {
			const id = characterIdFrom(key);
			if (id === undefined || !cell) continue;
			const games = Number(cell.games ?? cell.matches ?? 0);
			const wins = Number(cell.wins ?? 0);
			if (games > 0 || wins > 0) characters[id] = { games, wins };
		}
	} else if (raw.cm || raw.cw) {
		const merged = new Map<string, ProfileCharacterStats>();
		for (const [key, value] of Object.entries(raw.cm ?? {})) {
			merged.set(key, {
				games: Number(value ?? 0),
				wins: merged.get(key)?.wins ?? 0,
			});
		}
		for (const [key, value] of Object.entries(raw.cw ?? {})) {
			const prev = merged.get(key);
			merged.set(key, {
				games: prev?.games ?? 0,
				wins: Number(value ?? 0),
			});
		}
		characters = {};
		for (const [key, cell] of merged) {
			const id = characterIdFrom(key);
			if (id === undefined) continue;
			if (cell.games > 0 || cell.wins > 0) characters[id] = cell;
		}
	}
	return {
		updated: raw.updated ?? raw.u ?? 0,
		last_game: raw.last_game ?? raw.m,
		games: raw.games ?? raw.matches,
		wins: raw.wins,
		characters,
	};
}

function translatePlayer(raw: RawIrPlayer): IrPlayer {
	return { ...raw, char_id: characterId(raw.char_id) };
}

function translateHistogram(raw: RawIrHistogram): IrHistogram {
	return { ...raw, chars: characterIdRecord(raw.chars) };
}

function translateRip(raw: RawRipData): RipData {
	const players: RipData["players"] = {};
	for (const [baseline, entry] of Object.entries(raw.players)) {
		players[baseline] = { ...entry, c: characterIdRecord(entry.c) };
	}
	return {
		...raw,
		chars: characterIdRecord(raw.chars),
		player_tail: raw.player_tail.map(
			([sid, rip, rank, cid]): [string, number, number, CharacterId | null] => [
				sid,
				rip,
				rank,
				characterId(cid),
			],
		),
		combined_tail: raw.combined_tail.flatMap(
			([sid, cid, rip, rank]): [string, CharacterId, number, number][] => {
				const id = characterIdFromGameId(cid);
				return id === undefined ? [] : [[sid, id, rip, rank]];
			},
		),
		players,
	};
}

function translateActivity(raw: RawActivityMap): ActivityMap {
	const out: ActivityMap = {};
	for (const [sid, entry] of Object.entries(raw)) {
		const translated: ActivityMap[string] = {};
		if (entry.o !== undefined) translated.o = entry.o;
		for (const [key, value] of Object.entries(entry)) {
			if (key === "o" || value === undefined) continue;
			const id = characterIdFromGameId(key);
			if (id !== undefined) translated[id] = value;
		}
		out[sid] = translated;
	}
	return out;
}

export function translateLeaderboards(
	raw: RawLeaderboardsData,
): LeaderboardsData {
	return {
		...raw,
		characters: raw.characters.flatMap((c) => {
			const id = characterIdFromGameId(c.id);
			return id === undefined
				? []
				: [{ ...c, id, rows: c.rows.map(translatePlayer) }];
		}),
		overall: { ...raw.overall, rows: raw.overall.rows.map(translatePlayer) },
		combined: raw.combined.map(translatePlayer),
		histogram: translateHistogram(raw.histogram),
		rip: translateRip(raw.rip),
		activity: translateActivity(raw.activity),
	};
}

export function translateProfiles(raw: RawProfilesData): ProfilesData {
	const profiles = raw.profiles
		? Object.fromEntries(
				Object.entries(raw.profiles).map(([sid, p]) => [
					sid,
					translateProfile(p),
				]),
			)
		: undefined;
	return {
		...raw,
		profiles,
		active:
			raw.active === undefined
				? undefined
				: { ...raw.active, chars: characterIdRecord(raw.active.chars) },
		active_histogram:
			raw.active_histogram === undefined
				? undefined
				: translateHistogram(raw.active_histogram),
	};
}

export function translateAggregates(raw: RawAggregatesData): AggregatesData {
	return {
		...raw,
		characters: raw.characters.flatMap((c) => {
			const id = characterIdFrom(c.id);
			if (id === undefined) return [];
			const { matches, games, wins, ...rest } = c;
			return [
				{
					...rest,
					id,
					games: games ?? matches,
					wins,
				},
			];
		}),
		matchups: translateMatchupMap(raw.matchups),
	};
}
