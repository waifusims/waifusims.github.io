// Deterministic, non-Steam player ids. Pure functions only — importable
// from server components (static route generation) as well as client code.

function fnv1a(str: string, seed: number): number {
	let h = seed >>> 0;
	for (let i = 0; i < str.length; i++) {
		h ^= str.charCodeAt(i);
		h = Math.imul(h, 16777619) >>> 0;
	}
	return h >>> 0;
}

// Baseline player id for an unlinked account: deterministic, opaque,
// 14 chars — stable across builds and browsers, never a Steam id. Linked
// accounts resolve to their identity's id instead (p + baseline), so the
// two id shapes can never collide.
export function baselinePlayerId(steamid: string): string {
	const a = fnv1a(steamid, 0x811c9dc5);
	const b = fnv1a(`${steamid}#p`, 0x01000193 ^ 0x9e3779b9);
	return a.toString(36).padStart(7, "0") + b.toString(36).padStart(7, "0");
}
