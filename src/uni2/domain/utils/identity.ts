import { useEffect, useSyncExternalStore } from "react";
import raw from "#src/uni2/domain/data/identities.json";
import { baselinePlayerId } from "#src/uni2/domain/utils/ids";

// Player identity: one display name, any number of linked Steam accounts.
// Base data lives in src/data/uni2/identities.json (admin-edited, deployed
// via git). While the git-backed admin backend is not built yet, edits made
// through the profile UI are kept as a browser-local draft overlay that
// merges over the base file — so the UI and data flow are already final;
// saving later switches from the draft to committing identities.json.
export interface Identity {
	id: string;
	displayName: string;
	steamids: string[];
}

// --- Player ids ---------------------------------------------------------
// Every account has a player id that is never a Steam id. Unlinked accounts
// use a deterministic baseline derived from their Steam id; linked accounts
// resolve to their identity's id, which is minted as "p" + baseline (never
// typed, never edited — derived only). The prefix keeps identity ids from
// ever colliding with a raw 14-char baseline. Linking redirects the
// account's player id to the identity's id (old links included); unlinking
// falls back to the baseline.

// Mint an identity id from an account: p + that account's baseline.
export function mintIdentityId(steamid: string): string {
	return `p${baselinePlayerId(steamid)}`;
}

// Migrate any legacy id shape onto the derived form: raw Steam ids and
// unprefixed baselines become p + baseline.
function normalizeId(i: Identity): Identity {
	if (/^p[0-9a-z]{14}$/.test(i.id)) return i;
	if (/^\d{17}$/.test(i.id) && i.steamids.length > 0) {
		return { ...i, id: mintIdentityId(i.steamids[0]) };
	}
	return { ...i, id: `p${i.id}` };
}

const base = (raw).identities.map(
	normalizeId,
);

const DRAFT_KEY = "uni2_ir_identities_draft";

function readDraft(): Identity[] {
	try {
		const s = window.localStorage.getItem(DRAFT_KEY);
		if (!s) return [];
		const v: unknown = JSON.parse(s);
		return Array.isArray(v)
			? (v as Identity[]).map(normalizeId)
			: [];
	} catch {
		return [];
	}
}

function merge(baseList: Identity[], draftList: Identity[]): Identity[] {
	const map = new Map<string, Identity>();
	for (const i of baseList) map.set(i.id, i);
	for (const i of draftList) map.set(i.id, i);
	// One account belongs to exactly one identity: when two records claim the
	// same Steam id (e.g. an account moved between players, or a legacy draft
	// keyed differently), the later record wins the account and the earlier
	// keeps only its remaining ones.
	const out = [...map.values()];
	const bySid = new Map<string, string>();
	const taken = new Set<string>();
	for (const i of out) {
		for (const s of i.steamids) {
			const holder = bySid.get(s);
			if (holder !== undefined && holder !== i.id) {
				taken.add(`${holder}|${s}`);
			}
			bySid.set(s, i.id);
		}
	}
	return out
		.map((i) => ({
			...i,
			steamids: i.steamids.filter((s) => !taken.has(`${i.id}|${s}`)),
		}))
		.filter((i) => i.steamids.length > 0);
}

let snapshot: Identity[] = base;
let hydrated = false;
const listeners = new Set<() => void>();

function getSnapshot(): Identity[] {
	return snapshot;
}

function getServerSnapshot(): Identity[] {
	return base;
}

function subscribe(cb: () => void): () => void {
	listeners.add(cb);
	return () => {
		listeners.delete(cb);
	};
}

function emit(): void {
	for (const l of listeners) l();
}

// Apply the browser draft after hydration so static prerendered HTML
// (which only knows the base file) never mismatches.
function hydrate(): void {
	if (hydrated || typeof window === "undefined") return;
	hydrated = true;
	const draft = readDraft();
	if (draft.length === 0) return;
	snapshot = merge(base, draft);
	emit();
}

export function useIdentities(): Identity[] {
	const list = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
	useEffect(() => {
		hydrate();
	}, []);
	return list;
}

export function saveIdentities(next: Identity[]): void {
	try {
		window.localStorage.setItem(DRAFT_KEY, JSON.stringify(next));
	} catch {
		// storage unavailable — preview still applies in-memory
	}
	hydrated = true;
	snapshot = merge(base, next);
	emit();
}

export interface NameInfo {
	primary: string;
	note: string | null;
	identity: Identity | null;
	// The account's current player id: the identity's id when linked, the
	// baseline otherwise. Profile links go through this, so linking or
	// unlinking an account redirects its links immediately.
	playerId: string;
}

// Resolve how a row should be labeled: the identity's display name is
// primary; the account's current Steam persona is shown as a note when it
// differs.
export function makeNameResolver(
	identities: Identity[],
): (steamid: string, persona: string) => NameInfo {
	const bySid = new Map<string, Identity>();
	for (const id of identities) {
		for (const sid of id.steamids) bySid.set(sid, id);
	}
	return (steamid: string, persona: string): NameInfo => {
		const id = bySid.get(steamid) ?? null;
		if (!id) {
			return {
				primary: persona,
				note: null,
				identity: null,
				playerId: baselinePlayerId(steamid),
			};
		}
		return {
			primary: id.displayName,
			note: id.displayName === persona ? null : persona,
			identity: id,
			playerId: id.id,
		};
	};
}
