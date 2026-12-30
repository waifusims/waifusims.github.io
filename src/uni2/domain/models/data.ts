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
	players: number | null;
	rows: IrPlayer[];
}

export interface IrCounts {
	playerbase: number;
	combos_pooled: number;
	combos_rip: number;
	combos_ir: number;
}

export interface RipPlayerEntry {
	s: string;
	c: Partial<Record<CharacterId, [number, number]>>;
	o?: [number, number];
}

export interface RipData {
	generated_at: number;
	chars: Partial<Record<CharacterId, [string, number, number][]>>;
	player_tail: [string, number, number, CharacterId | null][];
	combined_tail: [string, CharacterId, number, number][];
	players: Record<string, RipPlayerEntry>;
}

export interface ProfileCharacterStats {
	games: number;
	wins: number;
}

export interface IrProfile {
	updated: number;
	last_game?: number[];
	games?: number;
	wins?: number;
	characters?: Partial<Record<CharacterId, ProfileCharacterStats>>;
}

export interface CharacterMatchupCell {
	games: number;
	wins: number;
}

export type CharacterMatchupMap = Partial<
	Record<CharacterId, Partial<Record<CharacterId, CharacterMatchupCell>>>
>;

export interface IrHistogram {
	lo: number;
	width: number;
	count: number;
	overall: number[];
	all: number[];
	chars: Partial<Record<CharacterId, number[]>>;
}

export interface ActiveSummary {
	total: number;
	ir?: number;
	irRankings?: number;
	chars: Partial<Record<CharacterId, number>>;
}

export type ActivityMap = Record<
	string,
	{ o?: number } & Partial<Record<CharacterId, number>>
>;

export interface LeaderboardsData {
	generated_at: number;
	appid: number;
	counts: IrCounts;
	overall: { board: string; entries: number; rows: IrPlayer[] };
	characters: IrCharacterBoard[];
	combined: IrPlayer[];
	histogram: IrHistogram;
	rip: RipData;
	personas: Record<string, [string, string]>;
	activity: ActivityMap;
}

export interface ProfilesData {
	generated_at: number;
	profiles?: Record<string, IrProfile>;
	active?: ActiveSummary;
	active_histogram?: IrHistogram;
}

export interface AggregateCharacter {
	id: CharacterId;
	name: string;
	players: number;
	ir: number;
	games?: number;
	wins?: number;
	games_ir?: number;
	ir_wins?: number;
}

export interface AggregatesData {
	generated_at: number;
	counts: IrCounts;
	characters: AggregateCharacter[];
	matchups?: CharacterMatchupMap;
}

export type IrData = LeaderboardsData & Partial<ProfilesData>;

export interface Playerbase {
	generated_at: number;
	total: number;
	newest_activity: number;
	history: { date: string; total: number }[];
}


export function topPercent(rank: number, total: number): string {
	const p = (rank / total) * 100;
	const s =
		p >= 10 ? p.toFixed(1) : p >= 0.1 ? p.toFixed(2) : p.toFixed(3);
	return `Top ${s}%`;
}
