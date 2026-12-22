"use client";

import { useEffect, useMemo, useState } from "react";
import type { IrData, IrPlayer, RipData } from "#src/uni2/domain/models/data";
import {
	characterIdFrom,
	type CharacterId,
} from "#src/uni2/domain/models/character";
import { useLeaderboardData } from "#src/uni2/react/queries/useLeaderboard";
import { baselinePlayerId } from "#src/uni2/domain/utils/ids";
import { makeNameResolver, useIdentities } from "#src/uni2/domain/utils/identity";
import { SteamIcon } from "#src/uni2/react/common/icons";
import { Chip } from "#src/common/react/Chip";
import { IrDistribution, IrDistributionSkeleton } from "#src/uni2/react/pages/statisticsPage/distribution";
import { Uni2Navbar } from "#src/uni2/react/common/navbar";
import { Uni2Main } from "#src/uni2/react/common/page";
import { LastUpdated } from "#src/uni2/react/common/last-updated";
import { ACTIVE_UI_ENABLED } from "#src/uni2/domain/models/featureFlags";
import { Skeleton, SkeletonBlock, SkeletonBlockRadius } from "#src/common/react/Skeleton";
import { Tooltip } from "#src/common/react/Tooltip";
import {
	autoUpdate,
	flip,
	offset,
	shift,
	size,
	useFloating,
} from "@floating-ui/react";
import { viewToSlug, type BoardView } from "#src/uni2/domain/utils/slugs";
import { ActivePlayersOnlyToggle } from "#src/uni2/react/common/ActivePlayersOnlyToggle";
import { CharacterIcon } from "#src/uni2/react/common/CharacterIcon";
import { Select, type SelectOption } from "#src/common/react/Select";

const PAGE_SIZE = 50;

// Active = a ranked match within 30 days of the data snapshot.
function isActivePlayer(
	profiles: IrData["profiles"],
	generatedAt: number,
	sid: string,
): boolean {
	const m = profiles?.[sid]?.m;
	if (!m || m[0] === 0) return false;
	const t = Date.UTC(m[0], m[1] - 1, m[2], m[3], m[4]) / 1000;
	return generatedAt - t <= 30 * 86400;
}

// A board row: an IR row straight from the snapshot, or a RIP-only row
// appended below the IR section (players without IR — sorted by RIP; in-game
// rank tiers D4..S+1 will re-sort these once available).
type Row = IrPlayer & { ripOnly?: boolean };

// The row's RIP score from the per-player index: the overall RIP on Player
// Rankings (board027 = each player's highest per-char RIP), the char's RIP
// on char boards and the combined board. Null when the player has no RIP
// record there (e.g. Zohar, which has no RIP board).
function ripOf(r: Row, view: BoardView, rip: RipData): number | null {
	if (r.ripOnly) return r.ir; // tail rows carry their RIP in `ir`
	const entry = rip.players[baselinePlayerId(r.steamid)];
	if (!entry) return null;
	if (view === "player") return entry.o?.[0] ?? null;
	if (r.char_id !== null) return entry.c[r.char_id]?.[0] ?? null;
	return entry.o?.[0] ?? null;
}

// The board comes from the route (/uni2/leaderboards/<slug>/) and initializes
// the view synchronously — no load flicker. Chip clicks rewrite the path.
export function Uni2IrLeaderboard({ leaderboardId }: { leaderboardId: BoardView | null }) {
	const {
		isLoading,
		generatedAt,
		combinedRows,
		overallBoard,
		characterBoards,
		histogram,
		activeHistogram,
		rip: ripData,
		profiles,
		personas,
		charsBySid,
	} = useLeaderboardData();
	const [selectedLeaderboardId, setSelectedLeaderboardId] = useState<BoardView>(leaderboardId ?? "overall");
	const [query, setQuery] = useState("");
	const [activeOnly, setActiveOnly] = useState(false);
	const [activeTableOnly, setActiveTableOnly] = useState(false);
	const [searchOpen, setSearchOpen] = useState(false);
	const { refs, floatingStyles } = useFloating({
		open: searchOpen,
		placement: "bottom-start",
		whileElementsMounted: autoUpdate,
		middleware: [
			offset(4),
			flip({ padding: 8 }),
			shift({ padding: 8 }),
			size({
				apply({ rects, elements }) {
					elements.floating.style.width = `${rects.reference.width}px`;
				},
			}),
		],
	});
	const [page, setPage] = useState(0);
	const identities = useIdentities();
	const nameOf = useMemo(() => makeNameResolver(identities), [identities]);

	// Virtual pages carry no prerendered metadata — the document title
	// follows the board selected from the URL.
	useEffect(() => {
		document.title = "UNI2 Stats - Leaderboards";
	}, [selectedLeaderboardId]);

	function selectView(v: BoardView): void {
		setSelectedLeaderboardId(v);
		setPage(0);
		window.history.replaceState(
			null,
			"",
			`/uni2/leaderboards?board=${viewToSlug(v)}`,
		);
	}

	const leaderboardSelectOptions: SelectOption[] = [
		{ id: "overall", label: "All Character Rankings" },
		{ id: "player", label: "Player Rankings" },
		...characterBoards.map((c) => ({
			id: c.id,
			label: c.name,
			icon: <CharacterIcon characterId={c.id} className="h-8 w-8" />,
		})),
	];
	function selectBoard(id: string): void {
		if (id === "player" || id === "overall") {
			selectView(id);
			return;
		}
		const cid = characterIdFrom(id);
		if (cid !== undefined) selectView(cid);
	}

	const board: { entries: number; rows: IrPlayer[] } =
		selectedLeaderboardId === "player"
			? overallBoard
			: selectedLeaderboardId === "overall"
				? { entries: combinedRows.length, rows: combinedRows }
				: (characterBoards.find((c) => c.id === selectedLeaderboardId) ?? overallBoard);

	const showChar = selectedLeaderboardId === "player" || selectedLeaderboardId === "overall";

	// Board label for the header line, e.g. "Player Rankings" or "Hyde".
	const viewLabel =
		selectedLeaderboardId === "player"
			? "Player Rankings"
			: selectedLeaderboardId === "overall"
				? "All Character Rankings"
				: (characterBoards.find((c) => c.id === selectedLeaderboardId)?.name ??
					"Player Rankings");

	// Percentile denominator depends on what the shown rank counts: a
	// character-board rank counts that character's players; the Overall rank
	// counts every player x character entry; the Player Rankings count is
	// against the entire playerbase (players without IR sit below).
	const boardChar =
		selectedLeaderboardId === "player" || selectedLeaderboardId === "overall"
			? null
			: (characterBoards.find((c) => c.id === selectedLeaderboardId) ?? null);

	// Precomputed histogram for whatever board is shown (step 2 output).
	const hist =
		activeOnly && activeHistogram ? activeHistogram : histogram;
	const distCounts =
		selectedLeaderboardId === "overall"
			? hist.all
			: boardChar
				? (hist.chars[boardChar.id] ?? hist.overall)
				: hist.overall;
	const distLabel = selectedLeaderboardId === "overall" ? "Rankings" : "Players";

	// RIP-only rows below the IR section: [steamid, rip, rank] tuples with
	// display ranks continuing after the IR rows. Persona + avatar come from
	// the transform's personas map, so these render like any other row.
	const tailRows = useMemo<Row[]>(() => {
		const bare = (rank: number, sid: string, ir: number, cid: CharacterId | null): Row => {
			const persona = personas[sid] ?? null;
			return {
				rank,
				steamid: sid,
				name: persona?.[0] ?? "",
				avatar: persona?.[1] ?? "",
				ir,
				char_id: cid,
				char:
					cid === null
						? null
						: (characterBoards.find((c) => c.id === cid)?.name ?? null),
				ripOnly: true,
			};
		};
		if (selectedLeaderboardId === "player") {
			return ripData.player_tail.map(([sid, ir, rank, cid]) =>
				bare(rank, sid, ir, cid),
			);
		}
		if (selectedLeaderboardId === "overall") {
			return ripData.combined_tail.map(([sid, cid, ir, rank]) =>
				bare(rank, sid, ir, cid),
			);
		}
		return (ripData.chars[selectedLeaderboardId] ?? []).map(([sid, ir, rank]) =>
			bare(rank, sid, ir, selectedLeaderboardId),
		);
	}, [selectedLeaderboardId, personas, characterBoards, ripData]);

	// IR rows first, RIP-only rows below — one list so search, percentiles
	// and pagination span the whole board.
	const allRows = useMemo<Row[]>(
		() => [...(board.rows as Row[]), ...tailRows],
		[board.rows, tailRows],
	);

	const rows = useMemo(() => {
		const q = query.trim().toLowerCase();
		const base = activeTableOnly
			? allRows.filter((r) => isActivePlayer(profiles, generatedAt, r.steamid))
			: allRows;
		if (!q) return base;
		return base
			.filter(
				(r) =>
					nameOf(r.steamid, r.name).primary.toLowerCase().includes(q) ||
					r.name.toLowerCase().includes(q) ||
					r.steamid.includes(q),
			)
			// Equal matches tie-break by board rank: higher-ranked players on top
			// (stable, so an exact rank tie keeps the board's own order).
			.sort((a, b) => a.rank - b.rank);
	}, [allRows, query, nameOf, activeTableOnly, profiles, generatedAt]);

	// 50 rows per page so the boards stay scannable; search and board
	// switches always restart at the first page.
	const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
	const safePage = Math.min(page, pageCount - 1);
	const pageRows = rows.slice(
		safePage * PAGE_SIZE,
		(safePage + 1) * PAGE_SIZE,
	);

	// Jump-to-page: Enter in the field (or blur) commits; out-of-range
	// values clamp, garbage resets to the current page.
	function jumpToPage(input: HTMLInputElement): void {
		const n = Number.parseInt(input.value, 10);
		if (Number.isNaN(n)) {
			input.value = String(safePage + 1);
			return;
		}
		const target = Math.min(pageCount, Math.max(1, n)) - 1;
		setPage(target);
		input.value = String(target + 1);
	}

	if (isLoading) {
		return (
			<div className="uni2-root">
				<Uni2Main>
					<Uni2Navbar active="leaderboards" />
					<LeaderboardSkeleton showChar={showChar} />
				</Uni2Main>
			</div>
		);
	}

	return (
		<div className="uni2-root">
			<Uni2Main>
				<Uni2Navbar active="leaderboards" />
				<div className="mb-2 flex justify-end text-xs text-white/60">
					<LastUpdated epoch={generatedAt} />
				</div>

				<p className="mb-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-sm text-white/60">
					<span>
						{viewLabel}: {allRows.length.toLocaleString()} rankings
					</span>
									</p>

				<div className="mb-5 sm:hidden">
					<Select
						label="Board"
						value={selectedLeaderboardId}
						options={leaderboardSelectOptions}
						onChange={selectBoard}
					/>
				</div>

				<nav className="mb-5 hidden flex-wrap gap-2 sm:flex">
					<Chip
							active={selectedLeaderboardId === "overall"}
							onClick={() => selectView("overall")}
						>
							All Character Rankings
							<Tooltip content="Includes separate entries for every character a player has played in ranked."><span className="inline-flex"><svg viewBox="0 0 16 16" className="h-4 w-4 text-white/40" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="8" cy="8" r="6.5" /><path d="M8 7.4v3.8" /><circle cx="8" cy="4.8" r="1" fill="currentColor" stroke="none" /></svg></span></Tooltip>
						</Chip>
					<Chip
							active={selectedLeaderboardId === "player"}
							onClick={() => selectView("player")}
						>
							Player Rankings
							<Tooltip content="Includes only one entry per player based on their highest IR (or RIP if they do not have any IR). Similar to the in-game “All Characters” leaderboards for IR and RIP."><span className="inline-flex"><svg viewBox="0 0 16 16" className="h-4 w-4 text-white/40" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="8" cy="8" r="6.5" /><path d="M8 7.4v3.8" /><circle cx="8" cy="4.8" r="1" fill="currentColor" stroke="none" /></svg></span></Tooltip>
						</Chip>
					{characterBoards.map((c) => (
						<Chip
							key={c.id}
							active={selectedLeaderboardId === c.id}
							onClick={() => selectView(c.id)}
							icon={
								<CharacterIcon characterId={c.id} className="h-6 w-6 rounded-full" />
							}
						>
							{c.name}
						</Chip>
					))}
				</nav>

				<h3 className="mb-3 text-xl font-semibold">IR Distribution</h3>
				<IrDistribution
					counts={distCounts}
					label={distLabel}
					geometry={hist}
					toggle={
						<span className="inline-flex items-center gap-2">
							<ActivePlayersOnlyToggle on={activeOnly} onChange={setActiveOnly} />
						</span>
					}
				/>

				<h2 className="mb-3 text-xl font-semibold">Rankings</h2>
				<div className="mb-4 flex items-center gap-3">
					<div
						ref={(node) => {
							refs.setReference(node);
						}}
						className="relative w-full max-w-xs"
					>
						<input
							type="search"
							value={query}
							onChange={(e) => {
								setQuery(e.target.value);
								setPage(0);
								setSearchOpen(true);
							}}
							onFocus={() => setSearchOpen(true)}
							onBlur={() => setSearchOpen(false)}
							onKeyDown={(e) => {
								if (e.key === "Escape") setSearchOpen(false);
							}}
							placeholder="Search player…"
							className="w-full rounded-md border border-white/20 bg-white/5 px-3.5 py-2 pr-9 text-base outline-none placeholder:text-white/40 focus:border-white/50"
						/>
						{query !== "" && (
							<button
								type="button"
								aria-label="Clear search"
								onClick={() => {
									setQuery("");
									setPage(0);
								}}
								className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1.5 text-white/40 transition-colors hover:text-white"
							>
								<svg
									viewBox="0 0 16 16"
									className="h-3.5 w-3.5"
									fill="none"
									stroke="currentColor"
									strokeWidth="1.5"
									aria-hidden="true"
								>
									<path d="M4 4l8 8M12 4l-8 8" />
								</svg>
							</button>
						)}
						{searchOpen &&
							query.trim() !== "" &&
							(() => {
								// Typeahead: the first distinct players among the
								// filtered rows (one row per player, not per combo).
								const seen = new Set<string>();
								const picks: Row[] = [];
								for (const r of rows) {
									if (seen.has(r.steamid)) continue;
									seen.add(r.steamid);
									picks.push(r);
									if (picks.length === 8) break;
								}
								if (picks.length === 0) return null;
								return (
									<ul
										ref={(node) => {
											refs.setFloating(node);
										}}
										style={floatingStyles}
										className="z-20 overflow-hidden rounded-md border border-white/20 bg-[#12131c] py-1 shadow-xl"
									>
										{picks.map((r) => {
											const info = nameOf(r.steamid, r.name);
											const primary =
												info.primary || `p${baselinePlayerId(r.steamid)}`;
											const chars = charsBySid.get(r.steamid) ?? [];
											return (
												<li key={r.steamid}>
													<button
														type="button"
														// mousedown fires before the input blurs, so the
														// pick registers before the dropdown closes
														onMouseDown={(e) => {
															e.preventDefault();
															setQuery(primary);
															setPage(0);
															setSearchOpen(false);
														}}
														className="flex w-full items-center gap-2.5 px-2.5 py-2 text-left hover:bg-white/10"
													>
														{r.avatar ? (
															<img
																src={r.avatar}
																alt=""
																width={28}
																height={28}
																loading="lazy"
																className="h-8 w-8 shrink-0 bg-black/30"
															/>
														) : (
															<span className="flex h-8 w-8 shrink-0 items-center justify-center bg-black/30">
																<SteamIcon className="h-4 w-4 text-white/40" />
															</span>
														)}
														<span className="min-w-0 flex-1 truncate text-sm">
															{primary}
															{info.note && (
																<span className="ml-1.5 text-white/55">
																	({info.note})
																</span>
															)}
														</span>
														<span className="flex shrink-0 items-center gap-0.5">
															{chars.slice(0, 3).map((cid) => (
																<CharacterIcon
																	key={cid}
																	characterId={cid}
																	className="h-6 w-6 rounded-full"
																/>
															))}
															{chars.length > 3 && (
																<span className="ml-0.5 text-xs text-white/50">
																	+{chars.length - 3} more
																</span>
															)}
														</span>
													</button>
												</li>
											);
										})}
										{rows.length > picks.length && (
											<li className="px-3 py-1.5 text-xs text-white/50">
												{rows.length - picks.length} more players…
											</li>
										)}
									</ul>
								);
							})()}
					</div>
					{query.trim() !== "" && (
						<span className="text-sm text-white/60">
							{rows.length} / {allRows.length}
						</span>
					)}

					<span className="ml-auto inline-flex items-center gap-2">
						<ActivePlayersOnlyToggle on={activeTableOnly} onChange={setActiveTableOnly} />
					</span>
				</div>

				{rows.length === 0 ? (
					<p className="text-base text-white/70">
						No players match “{query}”.
					</p>
				) : (
					<div className="overflow-x-auto">
						<table className="w-max min-w-full border-collapse text-left">
						<thead>
							<tr className="border-b border-white/25 text-base font-bold text-white sm:text-lg">
								<th className="w-16 px-2 py-1.5 sm:px-4 sm:py-2.5">Rank</th>
								<th className="px-2 py-1.5 sm:px-4 sm:py-2.5">Player</th>
								{showChar && <th className="w-0 whitespace-nowrap px-2 py-1.5 sm:px-4 sm:py-2.5">Character</th>}
								<th className="w-24 px-2 py-1.5 sm:px-4 sm:py-2.5 text-right">IR</th>
								<th className="w-24 px-2 py-1.5 sm:px-4 sm:py-2.5 text-right">RIP</th>
							</tr>
						</thead>
						<tbody className="text-sm sm:text-base">
							{pageRows.map((r, i) => {
								return (
								<tr
									key={`${r.steamid}-${r.char_id ?? "none"}`}
									className="border-b border-white/10 hover:bg-white/5"
								>
									<td className="px-2 py-1.5 sm:px-4 sm:py-2.5 tabular-nums text-white">
										{activeTableOnly ? safePage * PAGE_SIZE + i + 1 : r.rank}
									</td>
									<td className="px-2 py-1.5 sm:px-4 sm:py-2.5">
										{(() => {
											const { primary: resolved, note, playerId } = nameOf(
												r.steamid,
												r.name,
											);
											// Never show a raw Steam id: fall back to the
											// opaque player id the abstraction mints.
											const primary =
												resolved || `p${baselinePlayerId(r.steamid)}`;
											return (
												<div className="flex items-center gap-2.5">
													<a
														href={`/uni2/player?id=${playerId}`}
														aria-label="Player profile"
														className="shrink-0"
													>
														{r.avatar ? (
															<img
																src={r.avatar}
																alt=""
																width={40}
																height={40}
																loading="lazy"
																className="h-8 w-8 bg-black/30 sm:h-10 sm:w-10"
															/>
														) : (
															<span className="flex h-8 w-8 items-center justify-center bg-black/30 sm:h-10 sm:w-10">
																<SteamIcon className="h-4 w-4 text-white/40 sm:h-5 sm:w-5" />
															</span>
														)}
													</a>
													<div className="flex min-w-0 flex-col">
														<a
															href={`/uni2/player?id=${playerId}`}
															className="min-w-0 hover:underline"
														>
															<span
																className={
																	resolved
																		? "font-medium"
																		: "font-mono text-sm font-medium text-white/75"
																}
															>
																{primary}
																{note && (
																	<span className="ml-1.5 text-sm font-normal text-white/55">
																		({note})
																	</span>
																)}
															</span>
														</a>
																											</div>
												</div>
											);
										})()}
									</td>
									{showChar && (
										<td className="w-0 whitespace-nowrap px-2 py-1.5 sm:px-4 sm:py-2.5">
											{r.char ? (
												<a
													href={`/uni2/leaderboards?board=${r.char.toLowerCase()}`}
													className="flex items-center gap-2 whitespace-nowrap hover:underline"
												>
													<CharacterIcon
														characterId={r.char_id ?? characterIdFrom(r.char)}
														className="h-8 w-8 sm:h-10 sm:w-10"
													/>
													{r.char}
												</a>
											) : (
												// board027 records an overall RIP but no
												// per-character row exists to attribute it.
												<span className="text-white/50">Unknown</span>
											)}
										</td>
									)}
									<td className="px-2 py-1.5 sm:px-4 sm:py-2.5 text-right font-semibold tabular-nums">
										{r.ripOnly ? "-" : r.ir.toLocaleString()}
									</td>
									<td
										className={`px-2 py-1.5 sm:px-4 sm:py-2.5 text-right tabular-nums ${
											r.ripOnly
												? "font-semibold text-white"
												: "font-semibold text-white/70"
										}`}
									>
										{(() => {
											const rip = ripOf(r, selectedLeaderboardId, ripData);
											return rip === null ? "-" : rip.toLocaleString();
										})()}
									</td>
								</tr>
								);
							})}
						</tbody>
					</table>
					</div>
				)}
				{pageCount > 1 && (
					<div className="mt-4 flex items-center justify-between gap-1 sm:gap-3">
						<div className="flex items-center gap-1 sm:gap-2">
							<button
								type="button"
								disabled={safePage === 0}
								onClick={() => setPage(0)}
								aria-label="First page"
								className="rounded-md border border-white/25 px-2 py-1.5 text-sm font-bold text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent sm:px-3 sm:py-2"
							>
								<svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
									<path d="M4 4v8" />
									<path d="M11 4L6 8l5 4" />
								</svg>
							</button>
							<button
								type="button"
								disabled={safePage === 0}
								onClick={() => setPage(safePage - 1)}
								aria-label="Previous page"
								className="rounded-md border border-white/25 px-2 py-1.5 text-sm font-bold text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent sm:px-3 sm:py-2"
							>
								<svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
									<path d="M11 4L6 8l5 4" />
								</svg>
							</button>
						</div>
						<form
							className="flex items-center gap-1 text-xs text-white/60 sm:gap-2 sm:text-sm"
							onSubmit={(e) => {
								e.preventDefault();
								jumpToPage(
									e.currentTarget.elements.namedItem(
										"page",
									) as HTMLInputElement,
								);
							}}
						>
							<span>Page</span>
							<input
								name="page"
								// Remounts per page so the field always shows
								// the current page after a button jump.
								key={safePage}
								defaultValue={safePage + 1}
								inputMode="numeric"
								aria-label="Page number"
								onBlur={(e) => jumpToPage(e.currentTarget)}
								className="w-10 rounded-md border border-white/20 bg-white/5 px-1 py-1 text-center text-xs tabular-nums text-white outline-none focus:border-white/50 sm:w-16 sm:px-2 sm:py-1.5 sm:text-sm"
							/>
							<span>of {pageCount.toLocaleString()}</span>
						</form>
						<div className="flex items-center gap-1 sm:gap-2">
							<button
								type="button"
								disabled={safePage === pageCount - 1}
								onClick={() => setPage(safePage + 1)}
								aria-label="Next page"
								className="rounded-md border border-white/25 px-2 py-1.5 text-sm font-bold text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent sm:px-3 sm:py-2"
							>
								<svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
									<path d="M5 4l5 4-5 4" />
								</svg>
							</button>
							<button
								type="button"
								disabled={safePage === pageCount - 1}
								onClick={() => setPage(pageCount - 1)}
								aria-label="Last page"
								className="rounded-md border border-white/25 px-2 py-1.5 text-sm font-bold text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent sm:px-3 sm:py-2"
							>
								<svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
									<path d="M5 4l5 4-5 4" />
									<path d="M12 4v8" />
								</svg>
							</button>
						</div>
					</div>
				)}
			</Uni2Main>
		</div>
	);
}

// Loading placeholder mirroring the board page: last-updated line, board
// summary, chips, IR distribution, search row and the rankings table at its
// real column widths and row height (square 40px avatar), plus the pager.
function LeaderboardSkeleton({ showChar }: { showChar: boolean }) {
	return (
		<Skeleton>
			<div className="mb-2 flex justify-end">
				<SkeletonBlock className="h-4 w-32" />
			</div>
			<div className="mb-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
				<SkeletonBlock className="h-5 w-56" />
			</div>
			<nav className="mb-5 flex flex-wrap gap-2">
				<SkeletonBlock radius={SkeletonBlockRadius.Full} className="h-9 w-[210px]" />
				<SkeletonBlock radius={SkeletonBlockRadius.Full} className="h-9 w-[185px]" />
				{/* A roster-sized set of chips (~27); the exact roster only matters
				    for how many rows the chips wrap into, which this reproduces. */}
				{Array.from({ length: 27 }).map((_, i) => (
					<SkeletonBlock
						key={i}
						radius={SkeletonBlockRadius.Full}
						className="h-9"
						style={{ width: [104, 120, 112, 128, 96, 116][i % 6] }}
					/>
				))}
			</nav>
			<SkeletonBlock className="mb-3 h-7 w-32" />
			<section className="mb-6 border-b border-white/15 pb-6">
				<IrDistributionSkeleton height={240} />
			</section>
			<SkeletonBlock className="mb-3 h-7 w-20" />
			<div className="mb-4 flex items-center gap-3">
				<SkeletonBlock radius={SkeletonBlockRadius.Medium} className="h-[42px] w-full max-w-xs" />
				{ACTIVE_UI_ENABLED && (
					<span className="ml-auto inline-flex items-center gap-2">
						<SkeletonBlock radius={SkeletonBlockRadius.Full} className="h-5 w-9" />
						<SkeletonBlock className="h-4 w-28" />
					</span>
				)}
			</div>
			<div className="overflow-x-auto">
				<table className="w-max min-w-full border-collapse text-left">
					<thead>
						<tr className="border-b border-white/25">
							<th className="w-16 px-2 py-1.5 sm:px-4 sm:py-2.5">
								<SkeletonBlock className="h-7 w-10" />
							</th>
							<th className="px-2 py-1.5 sm:px-4 sm:py-2.5">
								<SkeletonBlock className="h-7 w-16" />
							</th>
							{showChar && (
								<th className="w-0 whitespace-nowrap px-2 py-1.5 sm:px-4 sm:py-2.5">
									<SkeletonBlock className="h-7 w-20" />
								</th>
							)}
							<th className="w-24 px-2 py-1.5 sm:px-4 sm:py-2.5">
								<SkeletonBlock className="ml-auto h-7 w-8" />
							</th>
							<th className="w-24 px-2 py-1.5 sm:px-4 sm:py-2.5">
								<SkeletonBlock className="ml-auto h-7 w-10" />
							</th>
						</tr>
					</thead>
					<tbody className="text-sm sm:text-base">
						{Array.from({ length: 8 }).map((_, i) => (
							<tr key={i} className="border-b border-white/10">
								<td className="px-2 py-1.5 sm:px-4 sm:py-2.5">
									<SkeletonBlock className="h-6 w-8" />
								</td>
								<td className="px-2 py-1.5 sm:px-4 sm:py-2.5">
									<div className="flex items-center gap-2.5">
										<SkeletonBlock
											radius={SkeletonBlockRadius.None}
											className="h-8 w-8 shrink-0 sm:h-10 sm:w-10"
										/>
										<SkeletonBlock className="h-6 w-40 max-w-full" />
									</div>
								</td>
								{showChar && (
									<td className="w-0 whitespace-nowrap px-2 py-1.5 sm:px-4 sm:py-2.5">
										<div className="flex items-center gap-2">
											<SkeletonBlock
												radius={SkeletonBlockRadius.None}
												className="h-8 w-8 shrink-0 sm:h-10 sm:w-10"
											/>
											<SkeletonBlock className="h-6 w-16" />
										</div>
									</td>
								)}
								<td className="px-2 py-1.5 sm:px-4 sm:py-2.5">
									<SkeletonBlock className="ml-auto h-6 w-12" />
								</td>
								<td className="px-2 py-1.5 sm:px-4 sm:py-2.5">
									<SkeletonBlock className="ml-auto h-6 w-20" />
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
			<div className="mt-4 flex flex-wrap items-center justify-between gap-3">
				<div className="flex items-center gap-2">
					<SkeletonBlock radius={SkeletonBlockRadius.Medium} className="h-[38px] w-[42px]" />
					<SkeletonBlock radius={SkeletonBlockRadius.Medium} className="h-[38px] w-[42px]" />
				</div>
				<div className="flex items-center gap-2">
					<SkeletonBlock className="h-5 w-10" />
					<SkeletonBlock radius={SkeletonBlockRadius.Medium} className="h-[34px] w-16" />
					<SkeletonBlock className="h-5 w-12" />
				</div>
				<div className="flex items-center gap-2">
					<SkeletonBlock radius={SkeletonBlockRadius.Medium} className="h-[38px] w-[42px]" />
					<SkeletonBlock radius={SkeletonBlockRadius.Medium} className="h-[38px] w-[42px]" />
				</div>
			</div>
		</Skeleton>
	);
}
