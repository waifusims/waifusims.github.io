import {
	characterEntries,
	type CharacterId,
} from "#src/uni2/domain/models/character";
import type { IrProfile } from "#src/uni2/domain/models/data";

// Active = a ranked match within 30 days of the profiles snapshot.
export const ACTIVE_WINDOW = 30 * 86400;

export interface ActiveCharacterUsage {
	// Active players with a ranked record on this character.
	players: number;
	// Ranked matches those players have on this character.
	matches: number;
	// Ranked wins those players have on this character.
	wins: number;
}

export interface ActiveUsage {
	// Active player-character ranking entries.
	totalRankings: number;
	byCharacter: Partial<Record<CharacterId, ActiveCharacterUsage>>;
	// Active players for whom this is their most played character.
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
	const epoch = matchEpoch(profile?.m);
	return epoch !== null && generatedAt - epoch <= ACTIVE_WINDOW;
}

// Steam ids of every active profile, for filtering leaderboard rows by the
// same 30-day rule the published active summary uses.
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

// Per-character active counts derived from the decoded per-profile ranked
// stats (cm/cw) in profiles.json. The published active.chars/active_histogram
// cover the IR boards only; these cover every ranked character entry.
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
		const cm = profile.cm;
		if (!cm) continue;
		let best = 0;
		for (const [, matches] of characterEntries(cm)) {
			if (matches > best) best = matches;
		}
		for (const [cid, matches] of characterEntries(cm)) {
			if (!matches || matches <= 0) continue;
			const entry = usage.byCharacter[cid] ?? {
				players: 0,
				matches: 0,
				wins: 0,
			};
			entry.players += 1;
			entry.matches += matches;
			entry.wins += profile.cw?.[cid] ?? 0;
			usage.byCharacter[cid] = entry;
			usage.totalRankings += 1;
		}
		if (best > 0) {
			for (const [cid, matches] of characterEntries(cm)) {
				if (matches === best) {
					usage.mains[cid] = (usage.mains[cid] ?? 0) + 1;
				}
			}
		}
	}
	return usage;
}
