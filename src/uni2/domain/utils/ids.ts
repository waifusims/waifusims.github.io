function fnv1a(str: string, seed: number): number {
	let h = seed >>> 0;
	for (let i = 0; i < str.length; i++) {
		h ^= str.charCodeAt(i);
		h = Math.imul(h, 16777619) >>> 0;
	}
	return h >>> 0;
}

// Deterministic 14-char id for an unlinked account; never a Steam id.
export function baselinePlayerId(steamid: string): string {
	const a = fnv1a(steamid, 0x811c9dc5);
	const b = fnv1a(`${steamid}#p`, 0x01000193 ^ 0x9e3779b9);
	return a.toString(36).padStart(7, "0") + b.toString(36).padStart(7, "0");
}
