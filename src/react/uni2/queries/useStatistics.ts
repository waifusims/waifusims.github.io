"use client";

import type { IrCharacterBoard, IrHistogram } from "#react/uni2/data";
import { useDataset } from "#react/uni2/queries/client";

// One row of the statistics popularity table: player share of the playerbase,
// ranking share of all character entries, the IR-only splits, and the ranked
// match totals for the games and winrate columns.
export interface PopularityRow {
	id: number;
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

// Statistics surface: totals, active set and the per-character popularity.
// The cheap indexes derived from the cached dataset live here (the data step)
// so the page itself only formats what it is given.
export function useStatisticsData() {
	const { data: d, ...rest } = useDataset();
	if (!d) {
		return {
			...rest,
			isLoading: true as const,
			generatedAt: 0,
			counts: { playerbase: 0, combos_pooled: 0, combos_rip: 0, combos_ir: 0 },
			characters: [] as IrCharacterBoard[],
			histogram: {
				lo: 0,
				width: 1,
				count: 1,
				overall: [],
				all: [],
				chars: {},
			} as IrHistogram,
			activeHistogram: undefined,
			active: undefined,
			irRankings: 0,
			irPlayers: 0,
			popularity: [] as PopularityRow[],
		};
	}
	const irRankings = d.histogram.all.reduce((a, b) => a + b, 0);
	const popularity: PopularityRow[] = d.characters
		.map((c) => {
			const players = c.players ?? 0;
			const ir = (d.histogram.chars[String(c.id)] ?? []).reduce(
				(a, b) => a + b,
				0,
			);
			return {
				id: c.id,
				name: c.name,
				players,
				playerPct: (players / d.counts.playerbase) * 100,
				entryPct: (players / d.counts.combos_pooled) * 100,
				ir,
				irPlayerPct: (ir / d.overall.entries) * 100,
				irPct: (ir / irRankings) * 100,
				matches: c.matches ?? 0,
				wins: c.wins,
			};
		})
		.sort((a, b) => b.players - a.players);
	return {
		...rest,
		isLoading: false as const,
		generatedAt: d.generated_at,
		counts: d.counts,
		characters: d.characters,
		histogram: d.histogram,
		activeHistogram: d.active_histogram,
		active: d.active,
		irRankings,
		irPlayers: d.overall.entries,
		popularity,
	};
}
