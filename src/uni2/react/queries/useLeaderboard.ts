"use client";

import { useMemo } from "react";
import {
	characterEntries,
	type CharacterId,
} from "#src/uni2/domain/models/character";
import type {
	IrCounts,
	IrHistogram,
	IrPlayer,
	RipData,
} from "#src/uni2/domain/models/data";
import { ACTIVE_UI_ENABLED } from "#src/uni2/domain/models/featureFlags";
import {
	useLeaderboards,
	useProfiles,
} from "#src/uni2/react/queries/client";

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

const EMPTY_BOARD = { board: "", entries: 0, rows: [] as IrPlayer[] };

// Leaderboard surface: pooled rows, per-view boards, the IR bins and the
// lookups the table/search need (character names, a player's characters).
// Boards come from leaderboards.json; profiles.json supplies the active-player
// stats and the active histogram when that UI is enabled.
export function useLeaderboardData() {
	const { data: d, ...rest } = useLeaderboards();
	const { data: profileData } = useProfiles(ACTIVE_UI_ENABLED);
	// Characters a player has a RIP record on, highest RIP first (the search
	// typeahead shows the first few icons).
	const charsBySid = useMemo(() => {
		const map = new Map<string, CharacterId[]>();
		if (!d) return map;
		for (const entry of Object.values(d.rip.players)) {
			map.set(
				entry.s,
				characterEntries(entry.c)
					.sort((a, b) => b[1][0] - a[1][0])
					.map(([cid]) => cid),
			);
		}
		return map;
	}, [d]);

	if (!d) {
		return {
			...rest,
			isLoading: true as const,
			generatedAt: 0,
			combinedRows: [] as IrPlayer[],
			overallBoard: EMPTY_BOARD,
			histogram: EMPTY_HISTOGRAM,
			activeHistogram: undefined,
			rip: EMPTY_RIP,
			counts: EMPTY_COUNTS,
			profiles: undefined,
			profilesGeneratedAt: 0,
			personas: {} as Record<string, [string, string]>,
			charsBySid,
		};
	}
	return {
		...rest,
		isLoading: false as const,
		generatedAt: d.generated_at,
		combinedRows: d.combined,
		overallBoard: d.overall,
		histogram: d.histogram,
		// Active filtering is based on profiles.json: its profiles carry each
		// player's last ranked match and its active_histogram has the active
		// IR distribution. Undefined until that file has loaded (or when the
		// active UI is off).
		activeHistogram: profileData?.active_histogram,
		rip: d.rip,
		counts: d.counts,
		profiles: profileData?.profiles,
		profilesGeneratedAt: profileData?.generated_at ?? 0,
		personas: d.personas,
		charsBySid,
	};
}
