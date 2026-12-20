"use client";

import { useMemo } from "react";
import {
	type IrCounts,
	type IrData,
	type IrPlayer,
	type RipData,
} from "#react/uni2/data";
import { baselinePlayerId } from "#react/uni2/ids";
import { useDataset } from "#react/uni2/queries/client";

export interface PlayerInfo {
	name: string;
	avatar: string;
}

export interface ProfileRow {
	board: string;
	rank: number;
	ir: number;
	char: string | null;
	steamid: string;
	// RIP for this character (null when the player has no RIP record there).
	rip?: number | null;
	// A player with RIP but no IR on this character: `rank` is the RIP rank,
	// `ir` is unused, and the IR column shows an em dash.
	ripOnly?: boolean;
}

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

// One player's profile surface: uploaded-profile fields, battle activity and
// every dataset index the page resolves players through (persona/avatar,
// board rows, baseline -> Steam id, character maps, tail ranks). The indexes
// are cheap lookups over the one cached dataset, built once per dataset.
export function usePlayerProfile(steamid: string | null) {
	const { data: d, ...rest } = useDataset();
	const indexes = useMemo(() => {
		const players = new Map<string, PlayerInfo>();
		const rowsBySid = new Map<string, ProfileRow[]>();
		const baselineToSid = new Map<string, string>();
		const charNameById = new Map<number, string>();
		const charIdByName = new Map<string, number>();
		const ripTailRank = new Map<string, number>();
		const overallRankByKey = new Map<string, number>();
		const charPlayersByName = new Map<string, number | null>();
		// Ranked matches/wins per character id, per Steam account, from the
		// uploaded profile blobs (cm/cw). Rows are per account - a linked
		// identity can span several - so each resolves through its own id.
		const charMatchesBySid = new Map<string, Map<number, number>>();
		const charWinsBySid = new Map<string, Map<number, number>>();
		// Overall ranked matches/wins per account (the blob totals), for the
		// Player Rankings row and the combined header line. `wins` is only
		// stored when nonzero, so a missing entry means zero wins.
		const overallMatchesBySid = new Map<string, number>();
		const overallWinsBySid = new Map<string, number>();
		if (!d) {
			return {
				players,
				rowsBySid,
				baselineToSid,
				charNameById,
				charIdByName,
				ripTailRank,
				overallRankByKey,
				charPlayersByName,
				charMatchesBySid,
				charWinsBySid,
				overallMatchesBySid,
				overallWinsBySid,
			};
		}

		// Persona/avatar per Steam ID for every player we have a profile for
		// (RIP-only included), with each IR row's inline copy filling gaps.
		for (const [sid, [name, avatar]] of Object.entries(d.personas)) {
			players.set(sid, { name, avatar });
		}
		const remember = (r: IrPlayer): void => {
			if (!players.has(r.steamid)) {
				players.set(r.steamid, { name: r.name, avatar: r.avatar });
			}
		};
		const push = (r: ProfileRow): void => {
			const list = rowsBySid.get(r.steamid) ?? [];
			list.push(r);
			rowsBySid.set(r.steamid, list);
		};
		for (const r of d.overall.rows) {
			remember(r);
			push({
				board: "Player Rankings",
				rank: r.rank,
				ir: r.ir,
				char: r.char,
				steamid: r.steamid,
			});
		}
		for (const c of d.characters) {
			for (const r of c.rows) {
				remember(r);
				push({
					board: c.name,
					rank: r.rank,
					ir: r.ir,
					char: c.name,
					steamid: r.steamid,
				});
			}
		}

		// Reverse index: baseline player id -> Steam id. The RIP index covers
		// the whole playerbase and carries the id, so a baseline URL resolves
		// to an account even when the player holds no IR row.
		for (const [b, e] of Object.entries(d.rip.players)) baselineToSid.set(b, e.s);
		// Belt and suspenders: any snapshot row absent from the RIP index (a
		// future IR-only player with no RIP record) still resolves.
		for (const r of d.overall.rows) {
			const b = baselinePlayerId(r.steamid);
			if (!baselineToSid.has(b)) baselineToSid.set(b, r.steamid);
		}
		for (const c of d.characters) {
			for (const r of c.rows) {
				const b = baselinePlayerId(r.steamid);
				if (!baselineToSid.has(b)) baselineToSid.set(b, r.steamid);
			}
		}

		// Character id <-> name, for reading the RIP index (keyed by char id)
		// while rows are keyed by name.
		for (const c of d.characters) {
			charNameById.set(c.id, c.name);
			charIdByName.set(c.name, c.id);
		}

		// Per-player character stats: cm/cw are sparse maps keyed by char id,
		// so only the characters a player actually played get an entry.
		const asCharMap = (
			stats: Record<string, number> | undefined,
		): Map<number, number> | null =>
			stats
				? new Map(
						Object.entries(stats).map(([cid, n]) => [Number(cid), n]),
					)
				: null;
		for (const [sid, p] of Object.entries(d.profiles ?? {})) {
			const cm = asCharMap(p.cm);
			if (cm) charMatchesBySid.set(sid, cm);
			const cw = asCharMap(p.cw);
			if (cw) charWinsBySid.set(sid, cw);
			if (p.matches !== undefined) overallMatchesBySid.set(sid, p.matches);
			if (p.wins !== undefined) overallWinsBySid.set(sid, p.wins);
		}

		// Displayed Player Rankings rank for players with no IR row: the RIP
		// tail's continuing rank (identical numbers to the leaderboard).
		for (const [sid, , rank] of d.rip.player_tail) ripTailRank.set(sid, rank);

		// Overall-board rank per (player, character).
		for (const r of d.combined) {
			overallRankByKey.set(`${r.steamid}:${r.char}`, r.rank);
		}

		// Players per character, for the percentile shown when hovering a rank.
		for (const c of d.characters) {
			charPlayersByName.set(c.name, c.players ?? null);
		}
		return {
			players,
			rowsBySid,
			baselineToSid,
			charNameById,
			charIdByName,
			ripTailRank,
			overallRankByKey,
			charPlayersByName,
			charMatchesBySid,
			charWinsBySid,
			overallMatchesBySid,
			overallWinsBySid,
		};
	}, [d]);

	if (!d) {
		return {
			...rest,
			isLoading: true as const,
			generatedAt: 0,
			profile: undefined,
			activity: undefined,
			personas: {} as IrData["personas"],
			profiles: undefined,
			activityBySid: undefined,
			rip: EMPTY_RIP,
			counts: EMPTY_COUNTS,
			playerbase: { total: 0 },
			...indexes,
		};
	}
	return {
		...rest,
		isLoading: false as const,
		generatedAt: d.generated_at,
		profile: steamid ? d.profiles?.[steamid] : undefined,
		activity: steamid ? d.activity[steamid] : undefined,
		personas: d.personas,
		profiles: d.profiles,
		activityBySid: d.activity,
		rip: d.rip,
		counts: d.counts,
			playerbase: { total: d.counts.playerbase },
		...indexes,
	};
}
