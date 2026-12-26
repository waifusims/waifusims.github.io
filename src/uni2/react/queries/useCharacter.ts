"use client";

import { useMemo } from "react";
import {
	characterById,
	type Character,
	type CharacterId,
} from "#src/uni2/domain/models/character";
import type {
	AggregateCharacter,
	IrCharacterBoard,
	IrHistogram,
} from "#src/uni2/domain/models/data";
import { ACTIVE_UI_ENABLED } from "#src/uni2/domain/models/featureFlags";
import { baselinePlayerId } from "#src/uni2/domain/utils/ids";
import { activeSteamIds, deriveActiveUsage } from "#src/uni2/domain/utils/active";
import {
	useAggregates,
	useLeaderboards,
	useProfiles,
} from "#src/uni2/react/queries/client";

export interface CharacterRankingRow {
	rank: number;
	steamid: string;
	name: string;
	avatar: string;
	ir: number;
	rip: number | null;
	ripOnly?: boolean;
}

const EMPTY_HISTOGRAM: IrHistogram = {
	lo: 0,
	width: 1,
	count: 1,
	overall: [],
	all: [],
	chars: {},
};

export function useCharacterData(characterId: CharacterId) {
	const { data: boards, ...boardsRest } = useLeaderboards();
	const { data: aggregates, ...aggregatesRest } = useAggregates();
	const { data: profiles, ...profilesRest } = useProfiles(ACTIVE_UI_ENABLED);

	const character: Character | undefined = characterById(characterId);
	const board: IrCharacterBoard | undefined = boards?.characters.find(
		(c) => c.id === characterId,
	);
	const aggregate: AggregateCharacter | undefined =
		aggregates?.characters.find((c) => c.id === characterId);
	const histogram = boards?.histogram ?? EMPTY_HISTOGRAM;
	const charHistogram = boards?.histogram.chars[characterId];
	const activeHistogram = profiles?.active_histogram;
	const active = profiles?.active;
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

	const rankings = useMemo<CharacterRankingRow[]>(() => {
		if (!boards || !board) return [];
		const irRows: CharacterRankingRow[] = board.rows.map((r) => {
			const entry = boards.rip.players[baselinePlayerId(r.steamid)];
			return {
				rank: r.rank,
				steamid: r.steamid,
				name: r.name,
				avatar: r.avatar,
				ir: r.ir,
				rip: r.char_id === null ? null : (entry?.c[r.char_id]?.[0] ?? null),
			};
		});
		const ripRows: CharacterRankingRow[] = (
			boards.rip.chars[characterId] ?? []
		).map(([sid, rip, rank]) => {
			const persona = boards.personas[sid];
			return {
				rank,
				steamid: sid,
				name: persona?.[0] ?? "",
				avatar: persona?.[1] ?? "",
				ir: 0,
				rip,
				ripOnly: true,
			};
		});
		return [...irRows, ...ripRows];
	}, [boards, board, characterId]);

	const ripValues = useMemo(() => {
		if (!boards) return [] as { sid: string; v: number }[];
		const vals: { sid: string; v: number }[] = [];
		for (const entry of Object.values(boards.rip.players)) {
			const score = entry.c[characterId];
			if (score) vals.push({ sid: entry.s, v: score[0] });
		}
		return vals;
	}, [boards, characterId]);

	return {
		...boardsRest,
		isLoading:
			boardsRest.isLoading ||
			aggregatesRest.isLoading ||
			(ACTIVE_UI_ENABLED && profilesRest.isLoading),
		generatedAt: Math.max(
			boards?.generated_at ?? 0,
			aggregates?.generated_at ?? 0,
			profiles?.generated_at ?? 0,
		),
		character,
		board,
		aggregate,
		histogram,
		charHistogram: charHistogram ?? [],
		activeHistogram,
		active,
		activeUsage,
		activeIds,
		rankings,
		ripValues,
	};
}
