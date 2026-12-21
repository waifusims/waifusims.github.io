// The published JSON still carries the game's integer character ids (in id
// columns and as record keys). These are the wire shapes exactly as fetched;
// the translate* functions convert them to the CharacterId-based domain models
// once, so no UI code ever handles a game id. When the pipeline starts emitting
// CharacterId itself, only this file changes.

import {
	characterIdFromGameId,
	type CharacterId,
} from "#src/uni2/domain/models/character";
import type {
	ActiveSummary,
	ActivityMap,
	AggregateCharacter,
	AggregatesData,
	IrCharacterBoard,
	IrHistogram,
	IrPlayer,
	IrProfile,
	LeaderboardsData,
	ProfilesData,
	RipData,
	RipPlayerEntry,
} from "#src/uni2/domain/models/data";

// ---------------------------------------------------------------------------
// Wire shapes
// ---------------------------------------------------------------------------

export type RawIrPlayer = Omit<IrPlayer, "char_id"> & {
	char_id: number | null;
};

export type RawIrCharacterBoard = Omit<IrCharacterBoard, "id" | "rows"> & {
	id: number;
	rows: RawIrPlayer[];
};

export type RawIrProfile = Omit<IrProfile, "cm" | "cw"> & {
	cm?: Record<string, number>;
	cw?: Record<string, number>;
};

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

export type RawAggregatesData = Omit<AggregatesData, "characters"> & {
	characters: (Omit<AggregateCharacter, "id"> & { id: number })[];
};

// ---------------------------------------------------------------------------
// Translation
// ---------------------------------------------------------------------------

function characterId(gameId: number | null | undefined): CharacterId | null {
	if (gameId == null) return null;
	return characterIdFromGameId(gameId) ?? null;
}

// Re-key a record from game ids to CharacterIds, dropping ids the roster does
// not know (there is nothing the UI could render for them).
function characterIdRecord<T>(
	raw: Record<string, T>,
): Partial<Record<CharacterId, T>> {
	const out: Partial<Record<CharacterId, T>> = {};
	for (const [key, value] of Object.entries(raw)) {
		const id = characterIdFromGameId(key);
		if (id !== undefined) out[id] = value;
	}
	return out;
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
					{
						...p,
						cm: p.cm === undefined ? undefined : characterIdRecord(p.cm),
						cw: p.cw === undefined ? undefined : characterIdRecord(p.cw),
					},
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
			const id = characterIdFromGameId(c.id);
			return id === undefined ? [] : [{ ...c, id }];
		}),
	};
}
