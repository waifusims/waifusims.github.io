import {
	characterEntries,
	type CharacterId,
} from "#src/uni2/domain/models/character";
import type { IrProfile } from "#src/uni2/domain/models/data";

export const ACTIVE_WINDOW = 30 * 86400;

export interface ActiveCharacterUsage {
	players: number;
	matches: number;
	wins: number;
}

export interface ActiveUsage {
	totalRankings: number;
	byCharacter: Partial<Record<CharacterId, ActiveCharacterUsage>>;
	mains: Partial<Record<CharacterId, number>>;
}

// Stored match times are UTC [year, month(1-12), day, hour, minute].
export function matchEpoch(m: number[] | undefined): number | null {
	if (!m || m[0] <= 0) return null;
	return Math.floor(Date.UTC(m[0], m[1] - 1, m[2], m[3], m[4]) / 1000);
}

export function isActiveProfile(
	profile: IrProfile | undefined,
	generatedAt: number,
): boolean {
	const epoch = matchEpoch(profile?.last_game);
	return epoch !== null && generatedAt - epoch <= ACTIVE_WINDOW;
}

export function activeSteamIds(
	profiles: Record<string, IrProfile> | undefined,
	generatedAt: number,
): Set<string> {
	const active = new Set<string>();
	if (!profiles || !generatedAt) return active;
	for (const [sid, profile] of Object.entries(profiles)) {
		if (isActiveProfile(profile, generatedAt)) active.add(sid);
	}
	return active;
}

// Derived from per-profile cm/cw; published active.chars/active_histogram
// only cover IR boards.
export function deriveActiveUsage(
	profiles: Record<string, IrProfile> | undefined,
	generatedAt: number,
): ActiveUsage | undefined {
	if (!profiles || !generatedAt) return undefined;
	const usage: ActiveUsage = {
		totalRankings: 0,
		byCharacter: {},
		mains: {},
	};
	for (const profile of Object.values(profiles)) {
		if (!isActiveProfile(profile, generatedAt)) continue;
		const characters = profile.characters;
		if (!characters) continue;
		let best = 0;
		for (const [, cell] of characterEntries(characters)) {
			if (cell.games > best) best = cell.games;
		}
		for (const [cid, cell] of characterEntries(characters)) {
			if (cell.games <= 0) continue;
			const entry = usage.byCharacter[cid] ?? {
				players: 0,
				matches: 0,
				wins: 0,
			};
			entry.players += 1;
			entry.matches += cell.games;
			entry.wins += cell.wins;
			usage.byCharacter[cid] = entry;
			usage.totalRankings += 1;
		}
		if (best > 0) {
			for (const [cid, cell] of characterEntries(characters)) {
				if (cell.games === best) {
					usage.mains[cid] = (usage.mains[cid] ?? 0) + 1;
				}
			}
		}
	}
	return usage;
}
