"use client";

import type {
	ActiveSummary,
	AggregateCharacter,
	IrHistogram,
} from "#src/uni2/domain/models/data";
import type { CharacterId } from "#src/uni2/domain/models/character";
import {
	useAggregates,
	useLeaderboards,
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
			irRankings: 0,
			irPlayers: 0,
			popularity: [] as PopularityRow[],
		};
	}
	const histogram = boards.histogram;
	const irRankings = histogram.all.reduce((a, b) => a + b, 0);
	const irPlayers = boards.overall.entries;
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
		}))
		.sort((a, b) => b.players - a.players);
	return {
		...aggregatesRest,
		isLoading: false as const,
		generatedAt: aggregates.generated_at,
		counts: aggregates.counts,
		characters: aggregates.characters,
		histogram,
		// The active set and its histogram live in profiles.json, which this
		// hook does not fetch; the active toggles fall back to all players.
		activeHistogram: undefined as IrHistogram | undefined,
		active: undefined as ActiveSummary | undefined,
		irRankings,
		irPlayers,
		popularity,
	};
}
