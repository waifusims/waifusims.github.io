"use client";

import { useEffect, useMemo, useState } from "react";
import type { IrPlayer, RipData } from "#src/uni2/domain/models/data";
import {
	characterById,
	characterIdFrom,
	type CharacterId,
} from "#src/uni2/domain/models/character";
import { useLeaderboardData } from "#src/uni2/react/queries/useLeaderboard";
import { baselinePlayerId } from "#src/uni2/domain/utils/ids";
import { activeSteamIds } from "#src/uni2/domain/utils/active";
import { makeNameResolver, useIdentities } from "#src/uni2/domain/utils/identity";
import { SteamIcon } from "#src/uni2/react/common/icons";
import { Chip } from "#src/common/react/Chip";
import {
	RatingDistribution,
	IrDistributionSkeleton,
	buildRatingHistogram,
	type RatingMode,
} from "#src/uni2/react/pages/statisticsPage/distribution";
import { Uni2Navbar } from "#src/uni2/react/common/navbar";
import { Uni2Main } from "#src/uni2/react/common/page";
import { LastUpdated } from "#src/uni2/react/common/last-updated";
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
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeadRow,
	TableHeaderCell,
	TableRow,
} from "#src/uni2/react/common/Table";
import { Select, type SelectOption } from "#src/common/react/Select";
import { Pagination } from "#src/uni2/react/common/Pagination";
import { InfoIcon } from "#src/common/react/InfoIcon";
import { ACTIVE_DEFINITION } from "#src/uni2/domain/data/copy";

const PAGE_SIZE = 50;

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

// The board comes from the route (/uni2/rankings/<slug>/) and initializes
// the view synchronously — no load flicker. Chip clicks rewrite the path.
export function Uni2IrLeaderboard({ leaderboardId }: { leaderboardId: BoardView | null }) {
	const {
		isLoading,
		generatedAt,
		combinedRows,
		overallBoard,
		histogram,
		activeHistogram,
		rip: ripData,
		profiles,
		profilesGeneratedAt,
		personas,
		charsBySid,
	} = useLeaderboardData();
	const [selectedLeaderboardId, setSelectedLeaderboardId] = useState<BoardView>(leaderboardId ?? "overall");
	const [query, setQuery] = useState("");
	const [activeOnly, setActiveOnly] = useState(false);
	const [activeTableOnly, setActiveTableOnly] = useState(false);
	const [ratingMode, setRatingMode] = useState<RatingMode>("ir");
	const [searchOpen, setSearchOpen] = useState(false);
	const { refs, floatingStyles } = useFloating({
		open: searchOpen,
		placement: "bottom-start",
		whileElementsMounted: autoUpdate,
		middleware: [
			offset(4),
			flip({ padding: 8 }),
			shift({ padding: 8 }),
			// Width stays ours (the list is wider than the input), but the
			// height must fit the space actually visible on the side the
			// popover opens. The on-screen keyboard shrinks the visual
			// viewport without resizing the layout viewport, so clamp to it.
			size({
				padding: 8,
				apply({ elements, placement, availableHeight }) {
					const vh =
						window.visualViewport?.height ?? window.innerHeight;
					const ref = elements.reference.getBoundingClientRect();
					const room =
						placement.startsWith("top") ? ref.top : vh - ref.bottom;
					elements.floating.style.maxHeight = `${Math.max(
						96,
						Math.min(availableHeight, room - 12),
					)}px`;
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
		document.title = "UNI2 Stats - Rankings";
	}, [selectedLeaderboardId]);

	function selectView(v: BoardView): void {
		setSelectedLeaderboardId(v);
		setPage(0);
		window.history.replaceState(
			null,
			"",
			`/uni2/rankings?board=${viewToSlug(v)}`,
		);
	}

	const leaderboardSelectOptions: SelectOption[] = [
		{ id: "overall", label: "All Character Rankings" },
		{ id: "player", label: "Player Rankings" },
	];
	function selectBoard(id: string): void {
		selectView(id === "player" ? "player" : "overall");
	}

	const board: { entries: number; rows: IrPlayer[] } =
		selectedLeaderboardId === "player"
			? overallBoard
			: { entries: combinedRows.length, rows: combinedRows };

	// Percentile denominator depends on what the shown rank counts: the
	// Overall rank counts every player x character entry; the Player Rankings
	// count is against the entire playerbase (players without IR sit below).
	// Precomputed histogram for whatever board is shown (step 2 output).
	const hist =
		activeOnly && activeHistogram ? activeHistogram : histogram;
	const irDistCounts =
		selectedLeaderboardId === "overall" ? hist.all : hist.overall;
	const distLabel = selectedLeaderboardId === "overall" ? "Rankings" : "Players";

	const activeIds = useMemo(
		() => activeSteamIds(profiles, profilesGeneratedAt),
		[profiles, profilesGeneratedAt],
	);

	const ripDist = useMemo(() => {
		const activeFilter = activeOnly && !!profiles;
		if (selectedLeaderboardId === "player") {
			const values: number[] = [];
			for (const entry of Object.values(ripData.players)) {
				if (entry.o && (!activeFilter || activeIds.has(entry.s))) values.push(entry.o[0]);
			}
			return buildRatingHistogram(values);
		}
		// All Character Rankings: one entry per player-character RIP record.
		const values: number[] = [];
		for (const entry of Object.values(ripData.players)) {
			if (activeFilter && !activeIds.has(entry.s)) continue;
			for (const score of Object.values(entry.c)) {
				if (score) values.push(score[0]);
			}
		}
		return buildRatingHistogram(values);
	}, [ripData, selectedLeaderboardId, activeOnly, profiles, activeIds]);

	const distCounts = ratingMode === "rip" ? ripDist.counts : irDistCounts;
	const distGeometry = ratingMode === "rip" ? ripDist.geometry : hist;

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
				char: cid === null ? null : (characterById(cid)?.name ?? null),
				ripOnly: true,
			};
		};
		if (selectedLeaderboardId === "player") {
			return ripData.player_tail.map(([sid, ir, rank, cid]) =>
				bare(rank, sid, ir, cid),
			);
		}
		return ripData.combined_tail.map(([sid, cid, ir, rank]) =>
			bare(rank, sid, ir, cid),
		);
	}, [selectedLeaderboardId, personas, ripData]);

	// IR rows first, RIP-only rows below — one list so search, percentiles
	// and pagination span the whole board.
	const allRows = useMemo<Row[]>(
		() => [...(board.rows as Row[]), ...tailRows],
		[board.rows, tailRows],
	);

	// The active table filter uses the profiles snapshot's own 30-day window,
	// matching the published active summary and histogram.
	const canFilterActive = !!profiles;

	const rows = useMemo(() => {
		const q = query.trim().toLowerCase();
		const base =
			activeTableOnly && canFilterActive
				? allRows.filter((r) => activeIds.has(r.steamid))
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
	}, [allRows, query, nameOf, activeTableOnly, activeIds, canFilterActive]);

	// 50 rows per page so the boards stay scannable; search and board
	// switches always restart at the first page.
	const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
	const safePage = Math.min(page, pageCount - 1);
	const pageRows = rows.slice(
		safePage * PAGE_SIZE,
		(safePage + 1) * PAGE_SIZE,
	);

	if (isLoading) {
		return (
			<div className="uni2-root">
				<Uni2Navbar active="leaderboards" />
				<Uni2Main>
					<LeaderboardSkeleton />
				</Uni2Main>
			</div>
		);
	}

	return (
		<div className="uni2-root">
			<Uni2Navbar active="leaderboards" />
			<Uni2Main>
				<div className="mb-5 sm:hidden">
					<Select
						label="Rankings"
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
				</nav>

				<section className="mb-6 border-b border-white/15 pb-6">
					<h3 className="mb-3 text-xl font-semibold">Rating Distribution</h3>
					<RatingDistribution
						counts={distCounts}
						label={distLabel}
						geometry={distGeometry}
						ratingLabel={ratingMode === "ir" ? "IR" : "RIP"}
						toggle={
							<span className="inline-flex flex-wrap items-center gap-x-4 gap-y-2">
								<span className="inline-flex items-center gap-1.5">
									<Chip active={ratingMode === "ir"} onClick={() => setRatingMode("ir")}>
										IR
									</Chip>
									<Chip active={ratingMode === "rip"} onClick={() => setRatingMode("rip")}>
										RIP
									</Chip>
								</span>
								<span className="inline-flex items-center gap-2">
									<ActivePlayersOnlyToggle
										on={activeOnly}
										onChange={setActiveOnly}
										disabled={ratingMode === "ir" ? !activeHistogram : !profiles}
									/>
									<InfoIcon
										content={ACTIVE_DEFINITION}
										label="Active players explanation"
									/>
								</span>
							</span>
						}
					/>
				</section>

				<h2 className="mb-3 text-xl font-semibold">Rankings</h2>
				<div className="mb-4 flex flex-wrap items-center gap-3">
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
										className="z-20 max-h-[60vh] w-[calc(100vw-2rem)] max-w-[420px] overflow-y-auto overscroll-contain rounded-md border border-white/20 bg-[#12131c] py-1 shadow-xl sm:w-[400px]"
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
														className="flex min-h-11 w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-white/10"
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
					<span className="inline-flex items-center gap-2">
						<ActivePlayersOnlyToggle
							on={activeTableOnly}
							onChange={setActiveTableOnly}
							disabled={!canFilterActive}
						/>
					</span>
				</div>

				{rows.length === 0 ? (
					<p className="text-base text-white/70">
						No players match “{query}”.
					</p>
				) : (
					<>
						<Pagination page={safePage} pageCount={pageCount} onChange={setPage} />
						<div className="overflow-x-auto">
							<Table>
						<TableHead>
							<TableHeadRow>
								<TableHeaderCell className="w-16">Rank</TableHeaderCell>
								<TableHeaderCell>Player</TableHeaderCell>
								<TableHeaderCell className="w-0 whitespace-nowrap">Character</TableHeaderCell>
								<TableHeaderCell className="w-24 text-right">IR</TableHeaderCell>
								<TableHeaderCell className="w-24 text-right">RIP</TableHeaderCell>
							</TableHeadRow>
						</TableHead>
						<TableBody>
							{pageRows.map((r, i) => {
								const cid = r.char_id ?? characterIdFrom(r.char);
								return (
								<TableRow
									key={`${r.steamid}-${r.char_id ?? "none"}`}
									className="hover:bg-white/5"
								>
									<TableCell className="tabular-nums text-white">
										{activeTableOnly ? safePage * PAGE_SIZE + i + 1 : r.rank}
									</TableCell>
									<TableCell>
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
									</TableCell>
									<TableCell className="w-0 whitespace-nowrap">
										{r.char ? (
											<a
												href={
													cid === undefined
														? `/uni2/rankings?board=${r.char.toLowerCase()}`
														: `/uni2/characters/${cid}`
												}
												className="flex items-center gap-2 whitespace-nowrap hover:underline"
											>
												<CharacterIcon
													characterId={cid}
													className="h-8 w-8 sm:h-10 sm:w-10"
												/>
												{r.char}
											</a>
										) : (
											// board027 records an overall RIP but no
											// per-character row exists to attribute it.
											<span className="text-white/50">Unknown</span>
										)}
									</TableCell>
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
										{(() => {
											const rip = ripOf(r, selectedLeaderboardId, ripData);
											return rip === null ? "-" : rip.toLocaleString();
										})()}
									</TableCell>
								</TableRow>
								);
							})}
						</TableBody>
					</Table>
					</div>
						<Pagination page={safePage} pageCount={pageCount} onChange={setPage} />
					</>
				)}
				<div className="mt-6 flex justify-center text-xs text-white/60">
					<LastUpdated epoch={generatedAt} />
				</div>
			</Uni2Main>
		</div>
	);
}

// Loading placeholder mirroring the board page: the board picker, IR
// distribution, search row and the rankings table at its real column widths
// and row height (square avatar), plus the pager and last-updated line.
function LeaderboardSkeleton() {
	return (
		<Skeleton>
			{/* Mobile gets the Select, sm+ gets the chip row. */}
			<div className="mb-5 flex items-center gap-2 sm:hidden">
				<SkeletonBlock className="h-5 w-12" />
				<SkeletonBlock radius={SkeletonBlockRadius.Medium} className="h-9 w-[200px]" />
			</div>
			<nav className="mb-5 hidden flex-wrap gap-2 sm:flex">
				<SkeletonBlock radius={SkeletonBlockRadius.Full} className="h-9 w-[210px]" />
				<SkeletonBlock radius={SkeletonBlockRadius.Full} className="h-9 w-[185px]" />
			</nav>
			<section className="mb-6 border-b border-white/15 pb-6">
				<SkeletonBlock className="mb-3 h-7 w-44" />
				<IrDistributionSkeleton height={240} />
			</section>
			<SkeletonBlock className="mb-3 h-7 w-20" />
			<div className="mb-4 flex items-center gap-3">
				<SkeletonBlock radius={SkeletonBlockRadius.Medium} className="h-[42px] w-full max-w-xs" />
				<span className="inline-flex items-center gap-2">
					<SkeletonBlock radius={SkeletonBlockRadius.Full} className="h-5 w-9" />
					<SkeletonBlock className="h-4 w-28" />
				</span>
			</div>
			<div className="mt-4 flex items-center justify-between gap-1 sm:gap-3">
				<div className="flex items-center gap-1 sm:gap-2">
					<SkeletonBlock radius={SkeletonBlockRadius.Medium} className="h-[34px] w-[34px] sm:h-[38px] sm:w-[42px]" />
					<SkeletonBlock radius={SkeletonBlockRadius.Medium} className="h-[34px] w-[34px] sm:h-[38px] sm:w-[42px]" />
				</div>
				<div className="flex items-center gap-1 sm:gap-2">
					<SkeletonBlock className="h-4 w-8 sm:h-5 sm:w-10" />
					<SkeletonBlock radius={SkeletonBlockRadius.Medium} className="h-6 w-10 sm:h-[34px] sm:w-16" />
					<SkeletonBlock className="h-4 w-10 sm:h-5 sm:w-12" />
				</div>
				<div className="flex items-center gap-1 sm:gap-2">
					<SkeletonBlock radius={SkeletonBlockRadius.Medium} className="h-[34px] w-[34px] sm:h-[38px] sm:w-[42px]" />
					<SkeletonBlock radius={SkeletonBlockRadius.Medium} className="h-[34px] w-[34px] sm:h-[38px] sm:w-[42px]" />
				</div>
			</div>
			<div className="overflow-x-auto">
				<Table>
					<TableHead>
						<TableHeadRow>
							<TableHeaderCell className="w-16">
								<SkeletonBlock className="h-7 w-10" />
							</TableHeaderCell>
							<TableHeaderCell>
								<SkeletonBlock className="h-7 w-16" />
							</TableHeaderCell>
							<TableHeaderCell className="w-0 whitespace-nowrap">
								<SkeletonBlock className="h-7 w-20" />
							</TableHeaderCell>
							<TableHeaderCell className="w-24">
								<SkeletonBlock className="ml-auto h-7 w-8" />
							</TableHeaderCell>
							<TableHeaderCell className="w-24">
								<SkeletonBlock className="ml-auto h-7 w-10" />
							</TableHeaderCell>
						</TableHeadRow>
					</TableHead>
					<TableBody>
						{Array.from({ length: 8 }).map((_, i) => (
							<TableRow key={i}>
								<TableCell>
									<SkeletonBlock className="h-6 w-8" />
								</TableCell>
								<TableCell>
									<div className="flex items-center gap-2.5">
										<SkeletonBlock
											radius={SkeletonBlockRadius.None}
											className="h-8 w-8 shrink-0 sm:h-10 sm:w-10"
										/>
										<SkeletonBlock className="h-6 w-40 max-w-full" />
									</div>
								</TableCell>
								<TableCell className="w-0 whitespace-nowrap">
									<div className="flex items-center gap-2">
										<SkeletonBlock
											radius={SkeletonBlockRadius.None}
											className="h-8 w-8 shrink-0 sm:h-10 sm:w-10"
										/>
										<SkeletonBlock className="h-6 w-16" />
									</div>
								</TableCell>
								<TableCell>
									<SkeletonBlock className="ml-auto h-6 w-12" />
								</TableCell>
								<TableCell>
									<SkeletonBlock className="ml-auto h-6 w-20" />
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</div>
			<div className="mt-4 flex items-center justify-between gap-1 sm:gap-3">
				<div className="flex items-center gap-1 sm:gap-2">
					<SkeletonBlock radius={SkeletonBlockRadius.Medium} className="h-[34px] w-[34px] sm:h-[38px] sm:w-[42px]" />
					<SkeletonBlock radius={SkeletonBlockRadius.Medium} className="h-[34px] w-[34px] sm:h-[38px] sm:w-[42px]" />
				</div>
				<div className="flex items-center gap-1 sm:gap-2">
					<SkeletonBlock className="h-4 w-8 sm:h-5 sm:w-10" />
					<SkeletonBlock radius={SkeletonBlockRadius.Medium} className="h-6 w-10 sm:h-[34px] sm:w-16" />
					<SkeletonBlock className="h-4 w-10 sm:h-5 sm:w-12" />
				</div>
				<div className="flex items-center gap-1 sm:gap-2">
					<SkeletonBlock radius={SkeletonBlockRadius.Medium} className="h-[34px] w-[34px] sm:h-[38px] sm:w-[42px]" />
					<SkeletonBlock radius={SkeletonBlockRadius.Medium} className="h-[34px] w-[34px] sm:h-[38px] sm:w-[42px]" />
				</div>
			</div>
			<div className="mt-6 flex justify-center">
				<SkeletonBlock className="h-4 w-32" />
			</div>
		</Skeleton>
	);
}
