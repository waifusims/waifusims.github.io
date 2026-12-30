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

export interface PopularityRow {
	id: CharacterId;
	name: string;
	players: number;
	playerPct: number;
	entryPct: number;
	ir: number;
	irPlayerPct: number;
	irPct: number;
	matches: number;
	// Absent when the dataset has no win data for the character.
	wins?: number;
	irMatches?: number;
	irWins?: number;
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

export function useStatisticsData() {
	const { data: aggregates, ...aggregatesRest } = useAggregates();
	const { data: boards } = useLeaderboards();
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
	const mainsByChar = new Map<CharacterId, number>();
	if (profiles?.profiles) {
		for (const p of Object.values(profiles.profiles)) {
			const characters = p.characters;
			if (!characters) continue;
			let best = 0;
			for (const v of Object.values(characters)) best = Math.max(best, v?.games ?? 0);
			if (best === 0) continue;
			for (const [cid, v] of Object.entries(characters)) {
				if ((v?.games ?? 0) === best) {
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
			matches: c.games ?? 0,
			wins: c.wins,
			irMatches: c.games_ir,
			irWins: c.ir_wins,
			mains: profiles?.profiles ? (mainsByChar.get(c.id) ?? 0) : undefined,
		}))
		.sort((a, b) => b.players - a.players);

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
				const stats = p?.characters?.[cid];
				const cm = stats?.games ?? 0;
				const cw = stats?.wins ?? 0;
				players++;
				matches += cm;
				wins += cw;
				let best = 0;
				if (p?.characters) {
					for (const v of Object.values(p.characters)) {
						best = Math.max(best, v?.games ?? 0);
					}
				}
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
