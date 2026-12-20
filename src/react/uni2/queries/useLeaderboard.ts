"use client";

import { useMemo } from "react";
import type {
	IrCharacterBoard,
	IrCounts,
	IrHistogram,
	IrPlayer,
	IrData,
	RipData,
} from "#react/uni2/data";
import { useDataset } from "#react/uni2/queries/client";

const EMPTY_HISTOGRAM: IrHistogram = {
	lo: 0,
	width: 1,
	count: 1,
	overall: [],
	all: [],
	chars: {},
};

const EMPTY_RIP: RipData = {
	generated_at: 0,
	chars: {},
	player_tail: [],
	combined_tail: [],
	players: {},
};

const EMPTY_COUNTS: IrCounts = {
	playerbase: 0,
	combos_pooled: 0,
	combos_rip: 0,
	combos_ir: 0,
};

const EMPTY_BOARD: IrData["overall"] = { board: "", entries: 0, rows: [] };

// Leaderboard surface: pooled rows, per-view boards, the IR bins and the
// lookups the table/search need (character names, a player's characters).
// Everything is derived from the one cached dataset.
export function useLeaderboardData() {
	const { data: d, ...rest } = useDataset();
	const { charNameById, charsBySid } = useMemo(() => {
		const charNameById = new Map<number, string>();
		const charsBySid = new Map<string, number[]>();
		if (!d) return { charNameById, charsBySid };
		for (const c of d.characters) charNameById.set(c.id, c.name);
		for (const entry of Object.values(d.rip.players)) {
			charsBySid.set(
				entry.s,
				Object.entries(entry.c)
					.sort((a, b) => b[1][0] - a[1][0])
					.map(([cid]) => Number(cid)),
			);
		}
		return { charNameById, charsBySid };
	}, [d]);

	if (!d) {
		return {
			...rest,
			isLoading: true as const,
			generatedAt: 0,
			combinedRows: [] as IrPlayer[],
			overallBoard: EMPTY_BOARD,
			characterBoards: [] as IrCharacterBoard[],
			characters: [] as IrCharacterBoard[],
			histogram: EMPTY_HISTOGRAM,
			activeHistogram: undefined,
			rip: EMPTY_RIP,
			counts: EMPTY_COUNTS,
			profiles: undefined,
			personas: {} as IrData["personas"],
			charNameById,
			charsBySid,
		};
	}
	return {
		...rest,
		isLoading: false as const,
		generatedAt: d.generated_at,
		combinedRows: d.combined,
		overallBoard: d.overall,
		characterBoards: d.characters,
		characters: d.characters,
		histogram: d.histogram,
		activeHistogram: d.active_histogram,
		rip: d.rip,
		counts: d.counts,
		profiles: d.profiles,
		personas: d.personas,
		charNameById,
		charsBySid,
	};
}
