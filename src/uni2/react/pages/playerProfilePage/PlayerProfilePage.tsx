"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { topPercent } from "#src/uni2/domain/models/data";
import { characterEntries } from "#src/uni2/domain/models/character";
import {
	usePlayerProfile,
	type ProfileRow,
} from "#src/uni2/react/queries/usePlayerProfile";
import {
	mintIdentityId,
	saveIdentities,
	useIdentities,
	type Identity,
} from "#src/uni2/domain/utils/identity";
import { baselinePlayerId } from "#src/uni2/domain/utils/ids";
import { SteamIcon } from "#src/uni2/react/common/icons";
import { LastUpdated } from "#src/uni2/react/common/last-updated";
import { Uni2Navbar } from "#src/uni2/react/common/navbar";
import { Uni2Main } from "#src/uni2/react/common/page";
import { ACTIVE_UI_ENABLED } from "#src/uni2/domain/models/featureFlags";
import { Skeleton, SkeletonBlock, SkeletonBlockRadius } from "#src/common/react/Skeleton";
import { formatPercentage } from "#src/common/utils/percentageUtils";
import { InfoIcon } from "#src/common/react/InfoIcon";
import { CharacterIcon } from "#src/uni2/react/common/CharacterIcon";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeadRow,
	TableHeaderCell,
	TableRow,
} from "#src/uni2/react/common/Table";

function useNow(): number {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const id = setInterval(() => setNow(Date.now()), 60_000);
		return () => clearInterval(id);
	}, []);
	return now;
}

function relative(now: number, epoch: number): string {
	const s = Math.max(0, Math.floor(now / 1000) - epoch);
	const units: [number, string][] = [
		[31536000, "year"],
		[2592000, "month"],
		[604800, "week"],
		[86400, "day"],
		[3600, "hour"],
		[60, "minute"],
	];
	for (const [secs, name] of units) {
		if (s >= secs) {
			const v = Math.floor(s / secs);
			return `${v} ${name}${v > 1 ? "s" : ""} ago`;
		}
	}
	return "just now";
}

// Stored UTC match times are [year, month(1-12), day, hour, minute].
function matchEpoch(m: number[] | undefined): number {
	if (!m || m[0] <= 0) return Number.NaN;
	return Math.floor(Date.UTC(m[0], m[1] - 1, m[2], m[3], m[4]) / 1000);
}

function matchDate(m: number[]): string {
	return new Date(Date.UTC(m[0], m[1] - 1, m[2], m[3], m[4])).toLocaleString(
		undefined,
		{
			year: "numeric",
			month: "short",
			day: "numeric",
			hour: "2-digit",
			minute: "2-digit",
		},
	);
}

// Hidden until real authentication exists.
const ADMIN_UI_ENABLED = false;

const INPUT =
	"rounded-md border border-white/20 bg-white/5 px-3 py-2 text-base outline-none placeholder:text-white/40 focus:border-white/50";

type ProfileSortKey =
	| "character"
	| "overallRank"
	| "characterRank"
	| "account"
	| "ir"
	| "rip"
	| "games"
	| "winrate";

interface ProfileSort {
	key: ProfileSortKey;
	dir: 1 | -1;
}

// First click picks the useful direction: ranks ascending, scores descending.
const DEFAULT_SORT_DIR: Record<ProfileSortKey, 1 | -1> = {
	character: 1,
	overallRank: 1,
	characterRank: 1,
	account: 1,
	ir: -1,
	rip: -1,
	games: -1,
	winrate: -1,
};

function SortTh({
	label,
	k,
	sort,
	setSort,
	className,
}: {
	label: string;
	k: ProfileSortKey;
	sort: ProfileSort;
	setSort: (s: ProfileSort) => void;
	className?: string;
}) {
	const active = sort.key === k;
	return (
		<TableHeaderCell
			aria-sort={
				active ? (sort.dir === 1 ? "ascending" : "descending") : "none"
			}
			className={className}
		>
			<button
				type="button"
				onClick={() =>
					setSort({
						key: k,
						dir: active ? (sort.dir === 1 ? -1 : 1) : DEFAULT_SORT_DIR[k],
					})
				}
				className="inline-flex items-center gap-1 transition-colors hover:text-white/70"
			>
				{label}
				<svg viewBox="0 0 8 12" className="h-3 w-2 shrink-0" aria-hidden="true">
					<path
						d="M4 0l4 5H0z"
						className={
							active && sort.dir === 1 ? "fill-uni-accent" : "fill-white/25"
						}
					/>
					<path
						d="M4 12L0 7h8z"
						className={
							active && sort.dir === -1 ? "fill-uni-accent" : "fill-white/25"
						}
					/>
				</svg>
			</button>
		</TableHeaderCell>
	);
}

interface ProfileTableRow extends ProfileRow {
	overallRank: number | null;
	charPlayers: number | null;
	matches: number | null;
	wins: number | null;
	accountName: string;
}

function compareTableRows(
	a: ProfileTableRow,
	b: ProfileTableRow,
	sort: ProfileSort,
): number {
	let c = 0;
	switch (sort.key) {
		case "character":
			c = a.board.localeCompare(b.board);
			break;
		case "overallRank":
			// Unplaced rows stay at the bottom in either direction.
			if (a.overallRank === null || b.overallRank === null) {
				if (a.overallRank !== b.overallRank) {
					return a.overallRank === null ? 1 : -1;
				}
				break;
			}
			c = a.overallRank - b.overallRank;
			break;
		case "characterRank":
			c = a.rank - b.rank;
			break;
		case "account":
			c = a.accountName.localeCompare(b.accountName);
			break;
		case "ir":
			c = a.ir - b.ir;
			break;
		case "rip":
			c = (a.rip ?? 0) - (b.rip ?? 0);
			break;
		case "games":
			c = (a.matches ?? 0) - (b.matches ?? 0);
			break;
		case "winrate": {
			const aw = a.matches ? (a.wins ?? 0) / a.matches : -1;
			const bw = b.matches ? (b.wins ?? 0) / b.matches : -1;
			c = aw - bw;
			break;
		}
	}
	if (c !== 0) return sort.dir * c;
	// Deterministic tie-break: character, then account.
	return (
		a.board.localeCompare(b.board) || a.accountName.localeCompare(b.accountName)
	);
}

function IdentityEditor({
	identity,
	viewingSteamid,
	identities,
	onCancel,
}: {
	identity: Identity | null;
	viewingSteamid: string | null;
	identities: Identity[];
	onCancel: () => void;
}) {
	const [displayName, setDisplayName] = useState(
		identity?.displayName ?? "",
	);
	const [accounts, setAccounts] = useState<string[]>(
		identity?.steamids ?? (viewingSteamid ? [viewingSteamid] : []),
	);
	const [msg, setMsg] = useState<string | null>(null);

	function save() {
		const name = displayName.trim();
		const sids = accounts.map((a) => a.trim()).filter(Boolean);
		if (!name) {
			setMsg("Display name is required.");
			return;
		}
		if (sids.length === 0) {
			setMsg("At least one Steam account is required.");
			return;
		}
		if (sids.some((s) => !/^\d{17}$/.test(s))) {
			setMsg("Steam IDs must be exactly 17 digits.");
			return;
		}
		// Derived, never typed: keep an existing identity's id, else mint one.
		const next: Identity = {
			id: identity?.id ?? mintIdentityId(sids[0]),
			displayName: name,
			steamids: sids,
		};
		saveIdentities([
			...identities.filter((i) => i.id !== next.id),
			next,
		]);
		setMsg("Saved.");
	}

	return (
		<section className="mb-8 rounded-lg border border-white/20 bg-white/[0.03] p-4">
			<h2 className="mb-3 text-sm font-semibold text-white/60">
				Identity (Admin)
			</h2>
			<label
				className="mb-1 block text-sm font-medium text-white/70"
				htmlFor="identity-name"
			>
				Display Name
			</label>
			<input
				id="identity-name"
				value={displayName}
				onChange={(e) => setDisplayName(e.target.value)}
				placeholder="e.g. stapler"
				className={`${INPUT} mb-3 w-full max-w-sm`}
			/>
			<label className="mb-1 block text-sm font-medium text-white/70">
				Linked Steam Accounts
			</label>
			<div className="mb-2 flex flex-col gap-2">
				{accounts.map((a, i) => (

					<div key={i} className="flex items-center gap-2">
						<input
							value={a}
							inputMode="numeric"
							placeholder="7656119…"
							onChange={(e) => {
								const next = [...accounts];
								next[i] = e.target.value;
								setAccounts(next);
							}}
							className={`${INPUT} w-64 font-mono`}
						/>
						{accounts.length > 1 && (
							<button
								type="button"
								aria-label="Remove account"
								onClick={() =>
									setAccounts(accounts.filter((_, j) => j !== i))
								}
								className="rounded-md border border-white/20 px-2.5 py-1.5 text-sm text-white/70 hover:bg-white/10"
							>
								✕
							</button>
						)}
					</div>
				))}
			</div>
			<button
				type="button"
				onClick={() => setAccounts([...accounts, ""])}
				className="mb-4 rounded-md border border-white/20 px-3 py-1.5 text-sm font-medium hover:bg-white/10"
			>
				Add Account
			</button>
			<div className="flex items-center gap-3">
				<button
					type="button"
					onClick={save}
					className="rounded-md bg-uni-accent px-4 py-2 text-sm font-semibold text-white hover:bg-uni-primary-100"
				>
					Save
				</button>
				<button
					type="button"
					onClick={onCancel}
					className="rounded-md border border-white/25 px-4 py-2 text-sm font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white"
				>
					Cancel
				</button>
				{msg && <span className="text-sm text-white/70">{msg}</span>}
			</div>
			<p className="mt-3 text-sm text-white/50">
				Saved to this browser only.
			</p>
		</section>
	);
}

interface Resolution {
	identity: Identity | null;
	sids: string[];
	// Canonical ?id= value, or null when unresolved (leave the URL untouched).
	canonical: string | null;
}

function PlayerErrorBody({ message }: { message: string }) {
	return (
		<>
			<h1 className="text-2xl font-semibold text-white">Error</h1>
			<p className="mt-2 text-base text-white">{message}</p>
		</>
	);
}

export function PlayerProfilePage({ playerId }: { playerId: string | null }) {
	const router = useRouter();
	const now = useNow();
	const identities = useIdentities();
	const [isAdmin, setIsAdmin] = useState(false);
	const [sort, setSort] = useState<ProfileSort>({
		key: "overallRank",
		dir: 1,
	});
	const {
		isLoading,
		generatedAt,
		profiles,
		rip: ripData,
		counts,
		playerbase,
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
	} = usePlayerProfile(playerId);

	// Resolve identity id, baseline, or legacy raw Steam id.
	const resolution = useMemo<Resolution | null>(() => {
		const id = playerId;
		const byBaseline = new Map(baselineToSid);
		for (const i of identities) {
			for (const s of i.steamids) {
				const b = baselinePlayerId(s);
				if (!byBaseline.has(b)) byBaseline.set(b, s);
			}
		}
		const ownerOf = (sid: string): Identity | null =>
			identities.find((i) => i.steamids.includes(sid)) ?? null;
		const fromSid = (sid: string): Resolution => {
			const owner = ownerOf(sid);
			if (owner) {
				return {
					identity: owner,
					sids: owner.steamids,
					canonical: owner.id,
				};
			}
			// Unknown accounts keep the raw id (nothing to redirect to).
			return {
				identity: null,
				sids: [sid],
				canonical: players.has(sid) ? baselinePlayerId(sid) : null,
			};
		};
		if (id) {
			const byId = identities.find((i) => i.id === id);
			if (byId) {
				return { identity: byId, sids: byId.steamids, canonical: byId.id };
			}
			// Legacy identity ids were raw Steam ids.
			if (/^\d{17}$/.test(id)) return fromSid(id);
			// p + baseline ids missing from the identity list resolve via the account.
			const key = /^p[0-9a-z]{14}$/.test(id) ? id.slice(1) : id;
			const sid = byBaseline.get(key);
			if (sid) {
				const owner = ownerOf(sid);
				return owner
					? { identity: owner, sids: owner.steamids, canonical: owner.id }
					: { identity: null, sids: [sid], canonical: key };
			}
			return null;
		}
		return null;
	}, [playerId, identities, players, baselineToSid]);

	// Rewrite legacy/baseline URLs to the canonical player id.
	useEffect(() => {
		if (!resolution?.canonical) return;
		const want = `/uni2/player?id=${encodeURIComponent(resolution.canonical)}`;
		const current = window.location.pathname + window.location.search;
		if (current !== want) router.replace(want, { scroll: false });
	}, [resolution, router]);

	useEffect(() => {
		if (!resolution) return;
		const sids = resolution.sids;
		const name =
			resolution.identity?.displayName ??
			(sids[0]
				? (players.get(sids[0])?.name || `p${baselinePlayerId(sids[0])}`)
				: "");
		document.title = name
			? `UNI2 Stats - ${name}`
			: "UNI2 Stats - Player Profile";
	}, [resolution, players]);

	const rows = useMemo(() => {
		if (!resolution) return [];
		const sids = resolution.sids;
		const list: ProfileRow[] = [];
		const seen = new Set<string>();
		for (const sid of sids) {
			const entry = ripData.players[baselinePlayerId(sid)];
			for (const r of rowsBySid.get(sid) ?? []) {
				if (r.board === "Player Rankings") continue;
				const cid = charIdByName.get(r.board);
				list.push({
					...r,
					rip:
						cid !== undefined && entry
							? (entry.c[cid]?.[0] ?? null)
							: null,
				});
				seen.add(`${sid}:${r.char}`);
			}
		}
		// Only add Player Rankings when no per-character row carries it.
		for (const sid of sids) {
			const overall = (rowsBySid.get(sid) ?? []).find(
				(r) => r.board === "Player Rankings",
			);
			if (overall && !seen.has(`${sid}:${overall.char}`)) {
				const entry = ripData.players[baselinePlayerId(sid)];
				list.push({ ...overall, rip: entry?.o?.[0] ?? null });
			}
		}
		// RIP-only rows sort after IR rows, matching the leaderboard.
		for (const sid of sids) {
			const entry = ripData.players[baselinePlayerId(sid)];
			if (!entry) continue;
			for (const [charId, [rip, ripRank]] of characterEntries(entry.c)) {
				const charName = charNameById.get(charId);
				if (!charName || seen.has(`${sid}:${charName}`)) continue;
				list.push({
					board: charName,
					rank: ripRank,
					ir: 0,
					rip,
					char: charName,
					steamid: sid,
					ripOnly: true,
				});
			}
			// board027 overall RIP fallback when there are no per-character rows.
			if (entry.o && !list.some((r) => r.steamid === sid)) {
				list.push({
					board: "Player Rankings",
					rank: ripTailRank.get(sid) ?? entry.o[1],
					ir: 0,
					rip: entry.o[0],
					char: null,
					steamid: sid,
					ripOnly: true,
				});
			}
		}
		list.sort((a, b) => {
			const aRip = Boolean(a.ripOnly);
			const bRip = Boolean(b.ripOnly);
			if (aRip !== bRip) return aRip ? 1 : -1;
			if (aRip) return (b.rip ?? 0) - (a.rip ?? 0) || a.board.localeCompare(b.board);
			return b.ir - a.ir || a.board.localeCompare(b.board);
		});
		return list;
	}, [
		resolution,
		rowsBySid,
		charIdByName,
		charNameById,
		ripData,
		ripTailRank,
	]);

	// Admin mode resets on navigation; saved identities persist separately.
	function toggleAdmin(v: boolean) {
		setIsAdmin(v);
	}

	if (isLoading) {
		return (
			<div className="uni2-root">
				<Uni2Navbar
					active="player"
					playerHref={playerId ? `/uni2/player?id=${playerId}` : "/uni2/player"}
				/>
				<Uni2Main>
					<ProfileSkeleton />
				</Uni2Main>
			</div>
		);
	}

	if (!playerId) {
		return (
			<div className="uni2-root">
				<Uni2Navbar active="player" playerHref={`/uni2/player?id=${playerId}`} />
				<Uni2Main>
					<PlayerErrorBody message="No player ID provided in URL." />
				</Uni2Main>
			</div>
		);
	}

	if (!resolution) {
		return (
			<div className="uni2-root">
				<Uni2Navbar active="player" playerHref={`/uni2/player?id=${playerId}`} />
				<Uni2Main>
					<PlayerErrorBody message={`Could not find a player with ID "${playerId}".`} />
				</Uni2Main>
			</div>
		);
	}

	const identity = resolution.identity;
	const sids = resolution.sids;
	const displayName =
		identity?.displayName ??
		(sids[0]
			? (players.get(sids[0])?.name || `p${baselinePlayerId(sids[0])}`)
			: "");
	const viewingSteamid = sids[0] ?? null;

	if (sids.length === 0) {
		return (
			<div className="uni2-root">
				<Uni2Navbar
					active="player"
					playerHref={`/uni2/player?id=${encodeURIComponent(playerId)}`}
				/>
				<Uni2Main>
					<PlayerErrorBody message={`Could not find a player with ID "${playerId}".`} />
				</Uni2Main>
			</div>
		);
	}

	const accounts = sids.map((sid) => {
		const info = players.get(sid);
		const overallRow = (rowsBySid.get(sid) ?? []).find(
			(r) => r.board === "Player Rankings",
		);
		return {
			sid,
			info,
			// IR rank, or the RIP tail rank for RIP-only players.
			overallRank: overallRow?.rank ?? ripTailRank.get(sid) ?? null,
		};
	});

	const placedRanks = accounts
		.map((a) => a.overallRank)
		.filter((r): r is number => r !== null);
	const playerRank =
		placedRanks.length > 0 ? Math.min(...placedRanks) : null;

	const persona =
		sids.length === 1 ? (players.get(sids[0])?.name ?? null) : null;
	const personaNote =
		identity && persona && persona !== identity.displayName
			? persona
			: null;

	// Hidden unless this player has decoded match data.
	const showGameColumns = rows.some((r) => {
		if (r.board === "Player Rankings")
			return (overallMatchesBySid.get(r.steamid) ?? 0) > 0;
		const cid = r.char ? charIdByName.get(r.char) : undefined;
		return (
			cid !== undefined &&
			(charMatchesBySid.get(r.steamid)?.get(cid) ?? 0) > 0
		);
	});
	const tableRows: ProfileTableRow[] = rows
		.map((r) => {
			const overallRank =
				(r.board === "Player Rankings"
					? overallRankBySid.get(r.steamid)
					: overallRankByKey.get(`${r.steamid}:${r.char}`)) ?? null;
			const charPlayers = r.char
				? (charPlayersByName.get(r.char) ?? null)
				: null;
			const cid = r.char ? charIdByName.get(r.char) : undefined;
			const matches =
				r.board === "Player Rankings"
					? (overallMatchesBySid.get(r.steamid) ?? null)
					: cid !== undefined
						? (charMatchesBySid.get(r.steamid)?.get(cid) ?? null)
						: null;
			const wins =
				r.board === "Player Rankings"
					? (overallWinsBySid.get(r.steamid) ?? null)
					: cid !== undefined
						? (charWinsBySid.get(r.steamid)?.get(cid) ?? null)
						: null;
			return {
				...r,
				overallRank,
				charPlayers,
				matches,
				wins,
				accountName: players.get(r.steamid)?.name ?? r.steamid,
			};
		})
		.sort((a, b) => compareTableRows(a, b, sort));

	const headerAvatar = accounts[0]?.info?.avatar ?? null;

	const overallTotals = sids.reduce(
		(t, sid) => ({
			matches: t.matches + (overallMatchesBySid.get(sid) ?? 0),
			wins: t.wins + (overallWinsBySid.get(sid) ?? 0),
		}),
		{ matches: 0, wins: 0 },
	);

	return (
		<div className="uni2-root">
			<Uni2Navbar active="player" playerHref={`/uni2/player?id=${playerId}`} />
			<Uni2Main>
				<header className="mb-8 flex flex-wrap items-center gap-5">
					{headerAvatar ? (
						<img
							src={headerAvatar.replace("_medium", "_full")}
							alt=""
							className="sm:h-[184px] sm:w-[184px] w-[92px] h-[92px] max-w-full shrink-0 bg-white/10 object-cover"
						/>
					) : (
						<div className="h-[92px] w-[92px] shrink-0 bg-white/10 sm:h-[184px] sm:w-[184px]" />
					)}
					<div className="min-w-0 flex-1">
						<h1 className="[overflow-wrap:anywhere] text-2xl font-bold tracking-tight sm:text-4xl">
							{displayName}
							{personaNote && (
								<span className="ml-2.5 text-base font-normal text-white/55 sm:text-xl">
									({personaNote})
								</span>
							)}

							{viewingSteamid && sids.length === 1 && (
								<a
									href={`https://steamcommunity.com/profiles/${viewingSteamid}`}
									target="_blank"
									rel="noreferrer"
									aria-label="Steam profile"
									className="ml-2.5 inline-flex align-middle text-white/70 transition-colors hover:text-white"
								>
									<SteamIcon className="h-5 w-5 sm:h-6 sm:w-6" />
								</a>
							)}
						</h1>
						<p className="mt-1.5 flex items-center gap-1.5 text-base font-semibold text-white sm:text-xl">
							Player Ranking:{" "}
							{playerRank !== null ? `#${playerRank}` : "Not placed"}
							{playerRank !== null && (
								<InfoIcon
									content={`Rank ${playerRank.toLocaleString()} of ${playerbase.total.toLocaleString()} (${topPercent(playerRank, playerbase.total)} of players)`}
									label="Player ranking details"
								/>
							)}
						</p>
						{overallTotals.matches > 0 && (
							<p className="mt-1 flex items-baseline gap-2 text-sm font-semibold text-white sm:text-base">
								{overallTotals.matches.toLocaleString()} games
								<span className="text-xs font-normal text-white/70 sm:text-sm">
									{formatPercentage(overallTotals.wins, overallTotals.matches)} winrate
								</span>
							</p>
						)}
						{(() => {
							if (!ACTIVE_UI_ENABLED) return null;
							const prof = sids.length === 1 ? profiles?.[sids[0]] : undefined;
							const m = prof?.last_game ?? [];
							const hasMatch = m[0] > 0;
							return (
								<p className="mt-1 flex flex-col text-xs text-white sm:text-sm">
									{/* <span className="flex items-center gap-1.5">
										<span className="font-bold">Last online:</span> {prof ? relative(now, prof.updated) : "unknown"}
										<InfoIcon
											content={
												prof
													? formatWhen(prof.updated)
													: "Profile data for this player is not available"
											}
											label="Last online details"
										/>
									</span> */}
									<span className="flex items-center gap-1.5">
										<span className="font-bold">Last ranked game:</span>{" "}
										{hasMatch ? relative(now, matchEpoch(m)) : "unknown"}
										{hasMatch && (
											<InfoIcon
												content={matchDate(m)}
												label="Exact last ranked game time"
											/>
										)}
										{ACTIVE_UI_ENABLED && (!hasMatch || now / 1000 - matchEpoch(m) > 30 * 86400) && (
											<>
												<span className="text-white/70">(inactive)</span>
												<InfoIcon
													content={
														hasMatch
															? "No ranked games played in the last 30 days. Player activity is refreshed daily."
															: "Profile data for this player is not available, so they are treated as inactive"
													}
													label="Inactive explanation"
												/>
											</>
										)}
									</span>
								</p>
							);
						})()}
					</div>
					<div className="flex shrink-0 items-center gap-2">
						{ADMIN_UI_ENABLED && (
							<button
								type="button"
								onClick={() => toggleAdmin(!isAdmin)}
								className={`rounded-md border px-3.5 py-2.5 text-sm font-medium transition-colors ${
									isAdmin
										? "border-uni-accent text-uni-accent"
										: "border-white/25 text-white/80 hover:bg-white/10 hover:text-white"
								}`}
							>
								Admin
							</button>
						)}
					</div>
</header>

				{ADMIN_UI_ENABLED && isAdmin && (
					<IdentityEditor
						key={identity?.id ?? viewingSteamid ?? "new"}
						identity={identity ?? null}
						viewingSteamid={viewingSteamid}
						identities={identities}
						onCancel={() => setIsAdmin(false)}
					/>
				)}

				<h2 className="mb-3 text-xl font-semibold">Character Rankings</h2>
				{rows.length === 0 ? (
					<p className="text-base text-white/70">
						No rankings in this snapshot for this player.
					</p>
				) : (
					<div className="overflow-x-auto">
						<Table className={showGameColumns ? "" : "hide-stat-cols"}>
						<TableHead>
							<TableHeadRow>
								<SortTh
									label="Character"
									k="character"
									sort={sort}
									setSort={setSort}
								/>
								<SortTh
									label="Overall Rank"
									k="overallRank"
									sort={sort}
									setSort={setSort}
									className="w-28 text-right"
								/>
								<SortTh
									label="Character Rank"
									k="characterRank"
									sort={sort}
									setSort={setSort}
									className="w-28 text-right"
								/>
								{sids.length > 1 && (
									<SortTh
										label="Account"
										k="account"
										sort={sort}
										setSort={setSort}
										className="w-32"
									/>
								)}
								<SortTh
									label="IR"
									k="ir"
									sort={sort}
									setSort={setSort}
									className="w-20 text-right"
								/>
								<SortTh
									label="RIP"
									k="rip"
									sort={sort}
									setSort={setSort}
									className="w-20 text-right"
								/>
								<SortTh
									label="Games"
									k="games"
									sort={sort}
									setSort={setSort}
									className="w-20 text-right"
								/>
								<SortTh
									label="Winrate"
									k="winrate"
									sort={sort}
									setSort={setSort}
									className="w-20 text-right"
								/>
							</TableHeadRow>
						</TableHead>
						<TableBody>
							{tableRows.map(({ overallRank, charPlayers, matches, wins, ...r }, i) => {
								const boardCid = charIdByName.get(r.board);
								return (
									<TableRow
										key={`${r.steamid}-${r.board}-${i}`}
										className="hover:bg-white/5"
									>
										<TableCell className="whitespace-nowrap">
											{r.board === "Player Rankings" ? (
												<span className="text-white">
													Player Rankings
													{r.char ? ` (${r.char})` : ""}
												</span>
											) : (
												<Link
													href={
														boardCid === undefined
															? `/uni2/rankings?board=${r.board.toLowerCase()}`
															: `/uni2/characters/${boardCid}`
													}
													className="flex items-center gap-2 whitespace-nowrap hover:underline"
												>
													<CharacterIcon
														characterId={boardCid}
														className="h-8 w-8 sm:h-10 sm:w-10"
													/>
													{r.board}
												</Link>
											)}
										</TableCell>
										<TableCell className="text-right font-semibold tabular-nums">
											{overallRank !== null ? (
												<span className="inline-flex items-center gap-1.5">
													{overallRank}
													<InfoIcon
														content={`${topPercent(overallRank, counts.combos_pooled)} of character rankings`}
														label="Overall rank explanation"
													/>
												</span>
											) : (
												"-"
											)}
										</TableCell>
										<TableCell className="text-right font-semibold tabular-nums">
											{charPlayers !== null ? (
												<span className="inline-flex items-center gap-1.5">
													{r.rank}
													<InfoIcon
														content={`${topPercent(r.rank, charPlayers)} of ${r.char} players`}
														label="Character rank explanation"
													/>
												</span>
											) : (
												r.rank
											)}
										</TableCell>
										{sids.length > 1 && (
											<TableCell className="text-xs text-white/60 sm:text-sm">
												{r.accountName}
											</TableCell>
										)}
										<TableCell className="text-right font-semibold tabular-nums">
											{r.ripOnly ? "-" : r.ir.toLocaleString()}
										</TableCell>
										<TableCell
											className={`text-right tabular-nums ${
												r.ripOnly
													? "font-semibold text-white"
													: "font-semibold text-white/70"
											}`}
										>
											{r.rip != null ? r.rip.toLocaleString() : "-"}
										</TableCell>
										<TableCell className="text-right font-semibold tabular-nums">
											{matches !== null ? (
												<span className="inline-flex items-center gap-1.5">
													{matches.toLocaleString()}
												</span>
											) : (
												"-"
											)}
										</TableCell>
										<TableCell className="text-right font-semibold tabular-nums">
											{formatPercentage(wins ?? 0, matches)}
										</TableCell>
									</TableRow>
								);
							})}
						</TableBody>
					</Table>
					</div>
				)}
				<div className="mt-6 flex justify-center text-xs text-white/60">
					<LastUpdated epoch={generatedAt} />
				</div>
			</Uni2Main>
		</div>
	);
}

function ProfileSkeleton() {
	return (
		<Skeleton>
			<header className="mb-8 flex flex-wrap items-center gap-5">
				<SkeletonBlock
					radius={SkeletonBlockRadius.None}
					className="h-[92px] w-[92px] max-w-full shrink-0 sm:h-[184px] sm:w-[184px]"
				/>
				<div className="min-w-0 flex-1">
					<SkeletonBlock className="h-8 w-48 max-w-full sm:h-10 sm:w-64" />
					<SkeletonBlock className="mt-1.5 h-6 w-36 sm:h-7 sm:w-44" />
					<SkeletonBlock className="mt-1 h-5 w-44 sm:h-6 sm:w-56" />
					{ACTIVE_UI_ENABLED && (
						<div className="mt-1 flex flex-col">
							<SkeletonBlock className="h-4 w-44 sm:h-5 sm:w-52" />
							<SkeletonBlock className="h-4 w-48 sm:h-5 sm:w-56" />
						</div>
					)}
				</div>
			</header>
			<SkeletonBlock className="mb-3 h-7 w-44" />
			<div className="overflow-x-auto">
				<Table>
					<TableHead>
						<TableHeadRow>
							<TableHeaderCell>
								<SkeletonBlock className="h-7 w-24" />
							</TableHeaderCell>
							<TableHeaderCell className="w-28">
								<SkeletonBlock className="ml-auto h-7 w-24" />
							</TableHeaderCell>
							<TableHeaderCell className="w-28">
								<SkeletonBlock className="ml-auto h-7 w-28" />
							</TableHeaderCell>
							<TableHeaderCell className="w-20">
								<SkeletonBlock className="ml-auto h-7 w-8" />
							</TableHeaderCell>
							<TableHeaderCell className="w-20">
								<SkeletonBlock className="ml-auto h-7 w-10" />
							</TableHeaderCell>
							<TableHeaderCell className="w-20">
								<SkeletonBlock className="ml-auto h-7 w-14" />
							</TableHeaderCell>
							<TableHeaderCell className="w-20">
								<SkeletonBlock className="ml-auto h-7 w-16" />
							</TableHeaderCell>
						</TableHeadRow>
					</TableHead>
					<TableBody>
						{Array.from({ length: 6 }).map((_, i) => (
							<TableRow key={i}>
								<TableCell className="whitespace-nowrap">
									<div className="flex items-center gap-2">
										<SkeletonBlock
											radius={SkeletonBlockRadius.None}
											className="h-8 w-8 shrink-0 sm:h-10 sm:w-10"
										/>
										<SkeletonBlock className="h-6 w-20" />
									</div>
								</TableCell>
								<TableCell>
									<SkeletonBlock className="ml-auto h-6 w-12" />
								</TableCell>
								<TableCell>
									<SkeletonBlock className="ml-auto h-6 w-14" />
								</TableCell>
								<TableCell>
									<SkeletonBlock className="ml-auto h-6 w-12" />
								</TableCell>
								<TableCell>
									<SkeletonBlock className="ml-auto h-6 w-20" />
								</TableCell>
								<TableCell>
									<SkeletonBlock className="ml-auto h-6 w-12" />
								</TableCell>
								<TableCell>
									<SkeletonBlock className="ml-auto h-6 w-12" />
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</div>
			<div className="mt-6 flex justify-center">
				<SkeletonBlock className="h-4 w-32" />
			</div>
		</Skeleton>
	);
}
