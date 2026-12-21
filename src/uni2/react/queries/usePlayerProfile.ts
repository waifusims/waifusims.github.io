"use client";

import { useMemo } from "react";
import {
	type IrCounts,
	type IrPlayer,
	type RipData,
} from "#src/uni2/domain/models/data";
import {
	characterEntries,
	type CharacterId,
} from "#src/uni2/domain/models/character";
import { baselinePlayerId } from "#src/uni2/domain/utils/ids";
import { useLeaderboards, useProfiles } from "#src/uni2/react/queries/client";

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
// board rows, baseline -> Steam id, character maps, tail ranks). Profiles come
// from profiles.json, the board/persona/RIP lookups from leaderboards.json.
export function usePlayerProfile(steamid: string | null) {
	const { data: profileData, ...profileRest } = useProfiles();
	const { data: boards, ...boardsRest } = useLeaderboards();
	const indexes = useMemo(() => {
		const players = new Map<string, PlayerInfo>();
		const rowsBySid = new Map<string, ProfileRow[]>();
		const baselineToSid = new Map<string, string>();
		const charNameById = new Map<CharacterId, string>();
		const charIdByName = new Map<string, CharacterId>();
		const ripTailRank = new Map<string, number>();
		const overallRankByKey = new Map<string, number>();
		const overallRankBySid = new Map<string, number>();
		const charPlayersByName = new Map<string, number | null>();
		// Ranked matches/wins per character id, per Steam account, from the
		// uploaded profile blobs (cm/cw). Rows are per account - a linked
		// identity can span several - so each resolves through its own id.
		const charMatchesBySid = new Map<string, Map<CharacterId, number>>();
		const charWinsBySid = new Map<string, Map<CharacterId, number>>();
		// Overall ranked matches/wins per account (the blob totals), for the
		// Player Rankings row and the combined header line. `wins` is only
		// stored when nonzero, so a missing entry means zero wins.
		const overallMatchesBySid = new Map<string, number>();
		const overallWinsBySid = new Map<string, number>();
		if (!boards || !profileData) {
			return {
				players,
				rowsBySid,
				baselineToSid,
				charNameById,
				charIdByName,
				ripTailRank,
				overallRankByKey,
				overallRankBySid,
				charPlayersByName,
				charMatchesBySid,
				charWinsBySid,
				overallMatchesBySid,
				overallWinsBySid,
			};
		}

		// Persona/avatar per Steam ID for every player we have a profile for
		// (RIP-only included), with each IR row's inline copy filling gaps.
		for (const [sid, [name, avatar]] of Object.entries(boards.personas)) {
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
		for (const r of boards.overall.rows) {
			remember(r);
			push({
				board: "Player Rankings",
				rank: r.rank,
				ir: r.ir,
				char: r.char,
				steamid: r.steamid,
			});
		}
		for (const c of boards.characters) {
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
		for (const [b, e] of Object.entries(boards.rip.players)) baselineToSid.set(b, e.s);
		// Belt and suspenders: any snapshot row absent from the RIP index (a
		// future IR-only player with no RIP record) still resolves.
		for (const r of boards.overall.rows) {
			const b = baselinePlayerId(r.steamid);
			if (!baselineToSid.has(b)) baselineToSid.set(b, r.steamid);
		}
		for (const c of boards.characters) {
			for (const r of c.rows) {
				const b = baselinePlayerId(r.steamid);
				if (!baselineToSid.has(b)) baselineToSid.set(b, r.steamid);
			}
		}

		// Character id <-> name, for reading the RIP index (keyed by char id)
		// while rows are keyed by name.
		for (const c of boards.characters) {
			charNameById.set(c.id, c.name);
			charIdByName.set(c.name, c.id);
		}

		// Per-player character stats: cm/cw are sparse maps keyed by char id,
		// so only the characters a player actually played get an entry.
		const asCharMap = (
			stats: Partial<Record<CharacterId, number>> | undefined,
		): Map<CharacterId, number> | null =>
			stats ? new Map(characterEntries(stats)) : null;
		for (const [sid, p] of Object.entries(profileData.profiles ?? {})) {
			const cm = asCharMap(p.cm);
			if (cm) charMatchesBySid.set(sid, cm);
			const cw = asCharMap(p.cw);
			if (cw) charWinsBySid.set(sid, cw);
			if (p.matches !== undefined) overallMatchesBySid.set(sid, p.matches);
			if (p.wins !== undefined) overallWinsBySid.set(sid, p.wins);
		}

		// Displayed Player Rankings rank for players with no IR row: the RIP
		// tail's continuing rank (identical numbers to the leaderboard).
		for (const [sid, , rank] of boards.rip.player_tail) ripTailRank.set(sid, rank);

		// Overall-board rank per (player, character).
		for (const r of boards.combined) {
			overallRankByKey.set(`${r.steamid}:${r.char}`, r.rank);
		}
		// The player's own rank on the overall board (Player Rankings row).
		for (const r of boards.overall.rows) overallRankBySid.set(r.steamid, r.rank);
		// RIP-only rows have no IR entry; their overall placement is the
		// All Character board's continuing rank from the RIP tail.
		for (const [tsid, cid, , rank] of boards.rip.combined_tail) {
			const cname = charNameById.get(cid);
			if (cname && !overallRankByKey.has(`${tsid}:${cname}`))
				overallRankByKey.set(`${tsid}:${cname}`, rank);
		}

		// Players per character, for the percentile shown when hovering a rank.
		for (const c of boards.characters) {
			charPlayersByName.set(c.name, c.players ?? null);
		}
		return {
			players,
			rowsBySid,
			baselineToSid,
			charNameById,
			charIdByName,
			ripTailRank,
			overallRankBySid,
			overallRankByKey,
			charPlayersByName,
			charMatchesBySid,
			charWinsBySid,
			overallMatchesBySid,
			overallWinsBySid,
		};
	}, [boards, profileData]);

	const isLoading = profileRest.isLoading || boardsRest.isLoading;
	if (!boards || !profileData) {
		return {
			...boardsRest,
			...profileRest,
			isLoading: true as const,
			generatedAt: 0,
			profile: undefined,
			activity: undefined,
			personas: {} as Record<string, [string, string]>,
			profiles: undefined,
			activityBySid: undefined,
			rip: EMPTY_RIP,
			counts: EMPTY_COUNTS,
			playerbase: { total: 0 },
			...indexes,
		};
	}
	return {
		...boardsRest,
		...profileRest,
		isLoading: isLoading ? (true as const) : (false as const),
		generatedAt: Math.max(boards.generated_at, profileData.generated_at),
		profile: steamid ? profileData.profiles?.[steamid] : undefined,
		activity: steamid ? boards.activity[steamid] : undefined,
		personas: boards.personas,
		profiles: profileData.profiles,
		activityBySid: boards.activity,
		rip: boards.rip,
		counts: boards.counts,
		playerbase: { total: boards.counts.playerbase },
		...indexes,
	};
}
