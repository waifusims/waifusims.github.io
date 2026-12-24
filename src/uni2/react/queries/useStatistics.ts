"use client";

import { useMemo } from "react";
import type {
	ActiveSummary,
	AggregateCharacter,
	IrHistogram,
} from "#src/uni2/domain/models/data";
import type { CharacterId } from "#src/uni2/domain/models/character";
import {
	activeSteamIds,
	deriveActiveUsage,
	isActiveProfile,
	type ActiveUsage,
} from "#src/uni2/domain/utils/active";
import {
	useAggregates,
	useLeaderboards,
	useProfiles,
} from "#src/uni2/react/queries/client";

// One row of the statistics popularity table: player share of the playerbase,
// ranking share of all character entries, the IR-only splits, and the ranked
// match totals for the games and winrate columns.
export interface PopularityRow {
	id: CharacterId;
	name: string;
	players: number;
	playerPct: number;
	entryPct: number;
	ir: number;
	irPlayerPct: number;
	irPct: number;
	// Ranked matches on the character (all players); 0 when absent.
	matches: number;
	// Ranked wins, absent when the dataset has no win data for the character.
	wins?: number;
	// Ranked matches / wins from IR-ranked players only (aggregates.json).
	irMatches?: number;
	irWins?: number;
	// Players whose most played character this is, from the profile blobs.
	// Undefined until profiles.json has loaded.
	mains?: number;
}

const EMPTY_HISTOGRAM: IrHistogram = {
	lo: 0,
	width: 1,
	count: 1,
	overall: [],
	all: [],
	chars: {},
};

// Statistics surface: totals and the per-character popularity come from
// aggregates.json; the histogram geometry and IR totals come from
// leaderboards.json. The cheap indexes derived from those files live here
// (the data step) so the page itself only formats what it is given.
export function useStatisticsData() {
	const { data: aggregates, ...aggregatesRest } = useAggregates();
	const { data: boards } = useLeaderboards();
	// Profile blobs carry ranked match counts per character for crawled
	// players; the popularity table's mains column and the active-player
	// filters are built from them.
	const { data: profiles } = useProfiles();
	const activeUsage = useMemo(
		() =>
			profiles?.profiles
				? deriveActiveUsage(profiles.profiles, profiles.generated_at)
				: undefined,
		[profiles],
	);
	const activeIds = useMemo(
		() =>
			profiles?.profiles
				? activeSteamIds(profiles.profiles, profiles.generated_at)
				: new Set<string>(),
		[profiles],
	);
	if (!aggregates || !boards) {
		return {
			...aggregatesRest,
			isLoading: true as const,
			generatedAt: 0,
			counts: { playerbase: 0, combos_pooled: 0, combos_rip: 0, combos_ir: 0 },
			characters: [] as AggregateCharacter[],
			histogram: EMPTY_HISTOGRAM,
			activeHistogram: undefined as IrHistogram | undefined,
			active: undefined as ActiveSummary | undefined,
			activeUsage: undefined as ActiveUsage | undefined,
			activeIds: new Set<string>(),
			irRankings: 0,
			irPlayers: 0,
			popularity: [] as PopularityRow[],
			irByChar: {} as Record<CharacterId, { players: number; matches: number; wins: number; mains: number }>,
			activeIrByChar: {} as Record<CharacterId, { players: number; matches: number; wins: number; mains: number }>,
			rip: { generated_at: 0, chars: {}, player_tail: [], combined_tail: [], players: {} },
		};
	}
	const histogram = boards.histogram;
	const irRankings = histogram.all.reduce((a, b) => a + b, 0);
	const irPlayers = boards.overall.entries;
	// How many players have each character as their most played: the maximum
	// of their per-character match counts. Ties count for every tied
	// character. The map is empty until profiles.json has loaded.
	const mainsByChar = new Map<CharacterId, number>();
	if (profiles?.profiles) {
		for (const p of Object.values(profiles.profiles)) {
			const cm = p.cm;
			if (!cm) continue;
			let best = 0;
			for (const v of Object.values(cm)) best = Math.max(best, v ?? 0);
			if (best === 0) continue;
			for (const [cid, v] of Object.entries(cm)) {
				if ((v ?? 0) === best) {
					const id = cid as CharacterId;
					mainsByChar.set(id, (mainsByChar.get(id) ?? 0) + 1);
				}
			}
		}
	}
	const popularity: PopularityRow[] = aggregates.characters
		.map((c) => ({
			id: c.id,
			name: c.name,
			players: c.players,
			playerPct: (c.players / aggregates.counts.playerbase) * 100,
			entryPct: (c.players / aggregates.counts.combos_pooled) * 100,
			ir: c.ir,
			irPlayerPct: (c.ir / boards.overall.entries) * 100,
			irPct: (c.ir / irRankings) * 100,
			matches: c.matches ?? 0,
			wins: c.wins,
			irMatches: c.games_ir,
			irWins: c.ir_wins,
			mains: profiles?.profiles ? (mainsByChar.get(c.id) ?? 0) : undefined,
		}))
		.sort((a, b) => b.players - a.players);

	// Per-character stats for IR-ranked players (and active+IR-ranked players),
	// computed from the actual IR board rows + profile cm/cw. This gives real
	// games/wins/mains for the "IR-ranked players only" toggle combinations.
	const irByChar = {} as Record<CharacterId, { players: number; matches: number; wins: number; mains: number }>;
	const activeIrByChar = {} as Record<CharacterId, { players: number; matches: number; wins: number; mains: number }>;
	if (profiles?.profiles) {
		const profs = profiles.profiles;
		const genAt = profiles.generated_at;
		for (const board of boards.characters) {
			const cid = board.id;
			let players = 0, matches = 0, wins = 0, mains = 0;
			let aPlayers = 0, aMatches = 0, aWins = 0, aMains = 0;
			for (const row of board.rows) {
				const p = profs[row.steamid];
				const cm = p?.cm?.[cid] ?? 0;
				const cw = p?.cw?.[cid] ?? 0;
				players++;
				matches += cm;
				wins += cw;
				// main if this char is their most played (by cm)
				let best = 0;
				if (p?.cm) for (const v of Object.values(p.cm)) best = Math.max(best, v ?? 0);
				if (best > 0 && cm === best) mains++;
				if (isActiveProfile(p, genAt)) {
					aPlayers++;
					aMatches += cm;
					aWins += cw;
					if (best > 0 && cm === best) aMains++;
				}
			}
			irByChar[cid] = { players, matches, wins, mains };
			activeIrByChar[cid] = { players: aPlayers, matches: aMatches, wins: aWins, mains: aMains };
		}
	}

	return {
		...aggregatesRest,
		isLoading: false as const,
		generatedAt: aggregates.generated_at,
		counts: aggregates.counts,
		characters: aggregates.characters,
		histogram,
		// Active summaries and their IR histogram come from profiles.json;
		// the derived usage covers every ranked character entry from cm/cw.
		activeHistogram: profiles?.active_histogram,
		active: profiles?.active,
		activeUsage,
		activeIds,
		irRankings,
		irPlayers,
		popularity,
		irByChar,
		activeIrByChar,
		rip: boards.rip,
	};
}
