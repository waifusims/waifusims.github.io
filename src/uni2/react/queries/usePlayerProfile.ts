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
	// RIP for this character; null when absent.
	rip?: number | null;
	// RIP-only row: rank is RIP rank, IR is unused.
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
		const charMatchesBySid = new Map<string, Map<CharacterId, number>>();
		const charWinsBySid = new Map<string, Map<CharacterId, number>>();
		// `wins` is only stored when nonzero.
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

		// Fall back to snapshot rows not covered by the RIP index.
		for (const [b, e] of Object.entries(boards.rip.players)) baselineToSid.set(b, e.s);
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

		for (const c of boards.characters) {
			charNameById.set(c.id, c.name);
			charIdByName.set(c.name, c.id);
		}

		for (const [sid, p] of Object.entries(profileData.profiles ?? {})) {
			if (p.characters) {
				const games = new Map<CharacterId, number>();
				const wins = new Map<CharacterId, number>();
				for (const [cid, cell] of characterEntries(p.characters)) {
					games.set(cid, cell.games);
					wins.set(cid, cell.wins);
				}
				charMatchesBySid.set(sid, games);
				charWinsBySid.set(sid, wins);
			}
			if (p.games !== undefined) overallMatchesBySid.set(sid, p.games);
			if (p.wins !== undefined) overallWinsBySid.set(sid, p.wins);
		}

		// Continuing rank after the IR section.
		for (const [sid, , rank] of boards.rip.player_tail) ripTailRank.set(sid, rank);

		for (const r of boards.combined) {
			overallRankByKey.set(`${r.steamid}:${r.char}`, r.rank);
		}
		for (const r of boards.overall.rows) overallRankBySid.set(r.steamid, r.rank);
		for (const [tsid, cid, , rank] of boards.rip.combined_tail) {
			const cname = charNameById.get(cid);
			if (cname && !overallRankByKey.has(`${tsid}:${cname}`))
				overallRankByKey.set(`${tsid}:${cname}`, rank);
		}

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
