// App-facing models for the UNI2 datasets. Character ids are CharacterIds:
// the published JSON still uses the game's integer ids, and the query layer
// translates it once while fetching (see react/queries/datasets.ts).

import type { CharacterId } from "#src/uni2/domain/models/character";

export interface IrPlayer {
	rank: number;
	steamid: string;
	name: string;
	avatar: string;
	ir: number;
	char_id: CharacterId | null;
	char: string | null;
}

export interface IrCharacterBoard {
	id: CharacterId;
	name: string;
	board: string;
	entries: number;
	// Players recorded on this character's RIP board (board000..026) — the
	// population of the character, IR-eligible or not. Null when unknown.
	players: number | null;
	rows: IrPlayer[];
}

// Exact populations computed by the transform (step 2) — never derived at
// runtime: playerbase = unique players with RIP or IR anywhere; combos_pooled
// = distinct player-character combos with RIP or IR (pooled-board percentile
// denominator); combos_rip / combos_ir = each side alone.
export interface IrCounts {
	playerbase: number;
	combos_pooled: number;
	combos_rip: number;
	combos_ir: number;
}

// One player's RIP index entry, keyed by baseline player id: s = the Steam id
// (a baseline URL resolves to an account), c[char_id] = [rip, rip_rank],
// o = overall RIP from board027.
export interface RipPlayerEntry {
	s: string;
	c: Partial<Record<CharacterId, [number, number]>>;
	o?: [number, number];
}

// RIP-only rows appended BELOW the IR rows on each board, with display ranks
// continuing after the IR section (equal RIP shares a rank). Tuples:
// chars[cid] = [steamid, rip, rank]; player_tail = [steamid, rip, rank,
// max_rip_char_id (null when unknown)]; combined_tail = [steamid, char_id,
// rip, rank]. players is the per-player profile index keyed by baseline id.
export interface RipData {
	generated_at: number;
	chars: Partial<Record<CharacterId, [string, number, number][]>>;
	player_tail: [string, number, number, CharacterId | null][];
	combined_tail: [string, CharacterId, number, number][];
	players: Record<string, RipPlayerEntry>;
}

// Player profile index from the data_slot_01 UGC crawl: u = Updated epoch
// (last active), m = last ranked match [y, mo, d, h, min] UTC, matches/wins =
// ranked totals from the uploaded profile blob (wins is only stored when
// nonzero). cm/cw = that player's ranked matches/wins per character id from
// the same blob, only nonzero entries.
export interface IrProfile {
	u: number;
	m?: number[];
	matches?: number;
	wins?: number;
	cm?: Partial<Record<CharacterId, number>>;
	cw?: Partial<Record<CharacterId, number>>;
}

export interface IrHistogram {
	lo: number;
	width: number;
	count: number;
	overall: number[];
	all: number[];
	chars: Partial<Record<CharacterId, number[]>>;
}

// Active ranked players (last match within 30 days of the snapshot), overall
// and per character. The summary and its histogram come from the same pass.
export interface ActiveSummary {
	total: number;
	ir?: number;
	irRankings?: number;
	chars: Partial<Record<CharacterId, number>>;
}

// Last recorded battle epoch per Steam id — o = overall, <char_id> = that
// character. From the battle-log boards; only players they list.
export type ActivityMap = Record<
	string,
	{ o?: number } & Partial<Record<CharacterId, number>>
>;

// ---------------------------------------------------------------------------
// The three published datasets. Each loop owns one file:
//   leaderboards.json - fast loop (boards only), no profile-derived fields
//   profiles.json     - slow loop (profile crawl + stats decode)
//   aggregates.json   - slow loop (per-character numbers for statistics)
// ---------------------------------------------------------------------------

export interface LeaderboardsData {
	generated_at: number;
	appid: number;
	counts: IrCounts;
	overall: { board: string; entries: number; rows: IrPlayer[] };
	characters: IrCharacterBoard[];
	// All Character Rankings, fully ranked by the transform (competition
	// ranking, equal IR shares a rank).
	combined: IrPlayer[];
	// Fixed-bin IR histograms per series, precomputed by the transform.
	histogram: IrHistogram;
	rip: RipData;
	// Persona lookup for every player we have a raw Steam profile for —
	// [name, avatar]. IR rows carry their own inline copy; RIP-only rows and
	// profiles fall back to this so they never show a bare Steam ID.
	personas: Record<string, [string, string]>;
	activity: ActivityMap;
}

export interface ProfilesData {
	generated_at: number;
	profiles?: Record<string, IrProfile>;
	active?: ActiveSummary;
	active_histogram?: IrHistogram;
}

// One row of the statistics aggregates: players/ir are board-derived, the
// rest are decoded from the uploaded profile blobs.
export interface AggregateCharacter {
	id: CharacterId;
	name: string;
	players: number;
	ir: number;
	matches?: number;
	wins?: number;
	games_ir?: number;
	ir_wins?: number;
}

export interface AggregatesData {
	generated_at: number;
	counts: IrCounts;
	characters: AggregateCharacter[];
}

// Compatibility alias: a component that needs one field across the split
// datasets can still read it from a combined view. New code should use the
// three payload types above.
export type IrData = LeaderboardsData & Partial<ProfilesData>;

// Persona fallback for rows that carry no inline name/avatar (the RIP-only
// tails). Returns [name, avatar] or null when we have no profile for the id.
export interface Playerbase {
	generated_at: number;
	total: number;
	newest_activity: number;
	history: { date: string; total: number }[];
}


// "Top X%" of the entire playerbase for a given rank. Players without IR are
// all below those with IR, so rank/total is the whole story: every player off
// the board counts underneath.
export function topPercent(rank: number, total: number): string {
	const p = (rank / total) * 100;
	const s =
		p >= 10 ? p.toFixed(1) : p >= 0.1 ? p.toFixed(2) : p.toFixed(3);
	return `Top ${s}%`;
}

// Every (player, character) IR row from all character boards, ranked together
// across characters — the "All Character Rankings" leaderboard. The transform
// does the sorting and ranking; this is the emitted list as-is.
