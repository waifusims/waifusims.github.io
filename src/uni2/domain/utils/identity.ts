import { useEffect, useSyncExternalStore } from "react";
import raw from "#src/uni2/domain/data/identities.json";
import { baselinePlayerId } from "#src/uni2/domain/utils/ids";

export interface Identity {
	id: string;
	displayName: string;
	steamids: string[];
}

export function mintIdentityId(steamid: string): string {
	return `p${baselinePlayerId(steamid)}`;
}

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
	// One account belongs to exactly one identity: later records win it.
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

// Apply the draft after hydration to avoid mismatching static prerendered HTML.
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
	playerId: string;
}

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
