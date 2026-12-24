"use client";

import { useEffect, useMemo, useState } from "react";
import {
	CharacterId,
	fullArtPath,
	getName,
} from "#src/uni2/domain/models/character";
import { makeNameResolver, useIdentities } from "#src/uni2/domain/utils/identity";
import { ACTIVE_UI_ENABLED } from "#src/uni2/domain/models/featureFlags";
import { formatPercentage } from "#src/common/utils/percentageUtils";
import { Skeleton, SkeletonBlock, SkeletonBlockRadius } from "#src/common/react/Skeleton";
import { Chip } from "#src/common/react/Chip";
import { useCharacterData } from "#src/uni2/react/queries/useCharacter";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeadRow,
	TableHeaderCell,
	TableRow,
} from "#src/uni2/react/common/Table";
import {
	RatingDistribution,
	IrDistributionSkeleton,
	buildRatingHistogram,
	type RatingMode,
} from "#src/uni2/react/pages/statisticsPage/distribution";
import { Pagination } from "#src/uni2/react/common/Pagination";
import { ActivePlayersOnlyToggle } from "#src/uni2/react/common/ActivePlayersOnlyToggle";

const PAGE_SIZE = 20;
import { Uni2Navbar } from "#src/uni2/react/common/navbar";
import { Uni2Main } from "#src/uni2/react/common/page";
import { LastUpdated } from "#src/uni2/react/common/last-updated";
import { InfoIcon } from "#src/common/react/InfoIcon";
import { ACTIVE_DEFINITION } from "#src/uni2/domain/data/copy";

// Per-character placement of the full art in the header. Defaults to the left
// edge of the art area (tucked under the name); set "center" or "right" for
// characters whose art reads better there. offsetY raises the art by a
// percentage of the header height, to skip empty space at the top of the
// source image (e.g. Izumi's); offsetX nudges it by a percentage of the art's
// own width. zoom scales the art (1 = the default upper-body crop).
const ART_PLACEMENT: Partial<
	Record<
		CharacterId,
		{
			align?: "left" | "center" | "right";
			offsetX?: number;
			offsetY?: number;
			zoom?: number;
		}
	>
> = {
	[CharacterId.Hyde]: { offsetX: -28, offsetY: 57.3, zoom: 2.205 },
	[CharacterId.Linne]: { offsetX: -29.6, offsetY: 2.5, zoom: 1.687 },
	[CharacterId.Waldstein]: { offsetX: -36.3, offsetY: 94.1, zoom: 1.431 },
	[CharacterId.Carmine]: { offsetX: -57.3, offsetY: 11.5, zoom: 2.101 },
	[CharacterId.Orie]: { offsetX: -25, offsetY: 105.6, zoom: 2.07 },
	[CharacterId.Gordeau]: { offsetX: -53.5, offsetY: 201.6, zoom: 3 },
	[CharacterId.Merkava]: { offsetX: -40.3, offsetY: 94.4, zoom: 1.47 },
	[CharacterId.Vatista]: { offsetX: -22.7, offsetY: 179.1, zoom: 2.642 },
	[CharacterId.Seth]: { offsetX: -23.6, offsetY: 8.1, zoom: 1.585 },
	[CharacterId.Yuzuriha]: { offsetX: -31.8, offsetY: 217.1, zoom: 2.608 },
	[CharacterId.Hilda]: { offsetX: -57.5, offsetY: 51.4, zoom: 1.835 },
	[CharacterId.Eltnum]: { offsetX: -45.8, offsetY: 79.4, zoom: 2.232 },
	[CharacterId.Nanase]: { offsetX: -28.3, offsetY: 81.6, zoom: 2.27 },
	[CharacterId.Byakuya]: { offsetX: -51.5, offsetY: 86.6, zoom: 2.258 },
	[CharacterId.Akatsuki]: { offsetX: -45.2, offsetY: 8.4, zoom: 1.903 },
	[CharacterId.Chaos]: { offsetX: -33.4, offsetY: -1.4, zoom: 2.241 },
	[CharacterId.Wagner]: { offsetX: -75.1, offsetY: 0.6, zoom: 1.894 },
	[CharacterId.Enkidu]: { offsetX: -47.9, offsetY: 9.7, zoom: 1.933 },
	[CharacterId.Londrekia]: { offsetX: -50.9, offsetY: 51.3, zoom: 2.211 },
	[CharacterId.Tsurugi]: { offsetX: -54.3, offsetY: 59.4, zoom: 2.348 },
	[CharacterId.Uzuki]: { offsetX: -39.2, offsetY: 172.2, zoom: 2.626 },
	[CharacterId.Mika]: { offsetX: -34.1, offsetY: 303.9, zoom: 3 },
	[CharacterId.Kaguya]: { offsetX: -60.6, offsetY: 104.5, zoom: 2.177 },
	[CharacterId.Kuon]: { offsetX: -46.9, offsetY: 299.1, zoom: 3 },
	[CharacterId.Phonon]: { offsetX: -50.3, offsetY: 53.1, zoom: 2.134 },
	[CharacterId.Ogre]: { offsetX: -22.4, offsetY: 19, zoom: 1.82 },
	[CharacterId.Izumi]: { offsetX: -45.2, offsetY: 190.7, zoom: 3 },
	[CharacterId.Zohar]: { offsetX: -45.5, offsetY: 165.6, zoom: 2.623 },
};

// One character's page: aggregate stats, IR distribution and the full IR
// ranking board. It replaces the per-character views the Rankings page used
// to carry, so character names link straight here.
export function CharacterPage({ characterId }: { characterId: CharacterId }) {
	const {
		isLoading,
		generatedAt,
		character,
		aggregate,
		histogram,
		charHistogram,
		activeHistogram,
		activeUsage,
		activeIds,
		rankings,
		ripValues,
	} = useCharacterData(characterId);
	const identities = useIdentities();
	const nameOf = useMemo(() => makeNameResolver(identities), [identities]);
	const [page, setPage] = useState(0);
	const [activeOnly, setActiveOnly] = useState(false);
	const [activeDistOnly, setActiveDistOnly] = useState(false);
	const [activeTableOnly, setActiveTableOnly] = useState(false);
	const [ratingMode, setRatingMode] = useState<RatingMode>("ir");
	const name = character?.name ?? getName(characterId) ?? characterId;
	const fullArt = fullArtPath(characterId);
	const artPlacement = ART_PLACEMENT[characterId] ?? {};
	const artAlign = artPlacement.align ?? "left";
	// Horizontal placement is left/center/right of the art area, then a nudge
	// in percent of the art's own width.
	const artLeft = artAlign === "center" ? 50 : artAlign === "right" ? 100 : 0;
	const artShift =
		(artAlign === "center" ? -50 : artAlign === "right" ? -100 : 0) +
		(artPlacement.offsetX ?? 0);
	const artZoom = artPlacement.zoom ?? 1;

	useEffect(() => {
		document.title = `UNI2 Stats - ${name}`;
	}, [name]);

	const ripDist = useMemo(
		() => buildRatingHistogram(ripValues.map((x) => x.v)),
		[ripValues],
	);
	const ripActiveDist = useMemo(
		() =>
			buildRatingHistogram(
				ripValues.filter((x) => activeIds.has(x.sid)).map((x) => x.v),
			),
		[ripValues, activeIds],
	);

	if (isLoading) {
		return (
			<div className="uni2-root">
				<Uni2Navbar
					active="character"
					characterHref={`/uni2/characters/${characterId}`}
					characterLabel={name}
				/>
				<Uni2Main>
					<CharacterPageSkeleton />
				</Uni2Main>
			</div>
		);
	}

	const winrate = aggregate?.matches
		? formatPercentage(aggregate.wins ?? 0, aggregate.matches)
		: "-";

	// "Active players only": when on, the headline numbers switch to the
	// character's active values (active players with a ranked record on it,
	// their ranked matches and wins from the profile stats).
	const charActiveUsage = activeUsage?.byCharacter[characterId];
	const shownPlayers = activeOnly
		? (charActiveUsage?.players ?? 0)
		: (aggregate?.players ?? 0);
	const shownMatches = activeOnly
		? (charActiveUsage?.matches ?? 0)
		: (aggregate?.matches ?? 0);
	const shownWinrate = activeOnly
		? charActiveUsage?.matches
			? formatPercentage(charActiveUsage.wins ?? 0, charActiveUsage.matches)
			: "-"
		: winrate;
	// "Active players only" for the IR Distribution: when on, the
	// character's distribution uses the active histogram bins and its
	// geometry.
	const distOn = activeDistOnly && !!activeHistogram;
	const irDistCounts = distOn
		? (activeHistogram?.chars[characterId] ?? [])
		: charHistogram;
	const irDistGeometry = distOn ? (activeHistogram ?? histogram) : histogram;
	const canFilterActive = !!activeUsage;
	const ripDistOn = activeDistOnly && canFilterActive;
	const activeRip = ripDistOn ? ripActiveDist : ripDist;
	const distCounts = ratingMode === "rip" ? activeRip.counts : irDistCounts;
	const distGeometry = ratingMode === "rip" ? activeRip.geometry : irDistGeometry;
	// The rankings table filters to active players when its toggle is on.
	const visibleRankings =
		activeTableOnly && canFilterActive
			? rankings.filter((r) => activeIds.has(r.steamid))
			: rankings;

	// The rankings table is paginated like the rankings page.
	const pageCount = Math.max(1, Math.ceil(visibleRankings.length / PAGE_SIZE));
	const safePage = Math.min(page, pageCount - 1);
	const pageRows = visibleRankings.slice(
		safePage * PAGE_SIZE,
		(safePage + 1) * PAGE_SIZE,
	);

	return (
		<div className="uni2-root overflow-x-clip">
			<div className="relative z-50">
				<Uni2Navbar
					active="character"
					characterHref={`/uni2/characters/${characterId}`}
					characterLabel={name}
				/>
			</div>
			<Uni2Main>
				{/* Full-body art as a backdrop behind/right of the name. The
				    wrapper clips at its bottom and 24px above its top (the
				    navbar's bottom edge: nav mb-4 + main pt-2), so the art can
				    fill the gap below the navbar and bleed left/right, but
				    never behind the navbar or below the header. object-contain
				    keeps every character's varying aspect ratio intact. */}
				<header className="relative mb-8 grid min-h-[140px] grid-cols-[auto_1fr] items-end gap-x-2 border-b border-white/10 sm:min-h-[180px]">
					{fullArt && (
						<div
							className="pointer-events-none relative col-start-2 row-start-1 -ml-3 self-stretch"
							style={{
								clipPath: "inset(-24px -100vmax 0 -100vmax)",
							}}
						>
							{/* Oversized art, top-anchored: the visible slice is the
							    character's upper body (head/chest). Plain img, not
							    FadeInImage, so the header portrait is instant. */}
							<img
								src={fullArt}
								alt=""
								style={{
									top: `-${artPlacement.offsetY ?? 0}%`,
									left: `${artLeft}%`,
									height: `${220 * artZoom}%`,
									transform: `translateX(${artShift}%)`,
								}}
								className="absolute w-auto max-w-none object-contain object-top opacity-90"
							/>
						</div>
					)}
					<h1 className="relative z-10 col-start-1 row-start-1 pb-5 [overflow-wrap:anywhere] text-4xl font-bold tracking-tight [text-shadow:0_2px_4px_rgba(0,0,0,0.6)] sm:text-6xl">
						{name}
					</h1>
					{/* Headline numbers, kept in the title area instead of cards. */}
					<div className="relative z-10 col-start-2 row-start-1 flex flex-col items-end justify-end gap-1 pb-5 text-right">
						{ACTIVE_UI_ENABLED && (
							<div className="flex items-center gap-2">
								<ActivePlayersOnlyToggle
									on={activeOnly}
									onChange={setActiveOnly}
									disabled={!activeUsage}
								/>
								<InfoIcon
									content={ACTIVE_DEFINITION}
									label="Active players explanation"
								/>
							</div>
						)}
						<div className="flex items-end justify-end gap-2 sm:gap-8">
							<HeaderStat
								label="Players"
								value={shownPlayers.toLocaleString()}
							/>
							<HeaderStat
								label="Total Games"
								value={shownMatches.toLocaleString()}
							/>
							<HeaderStat label="Winrate" value={shownWinrate} />
						</div>
					</div>
				</header>

				<section className="mb-6 border-b border-white/15 pb-6">
					<h2 className="mb-3 text-xl font-semibold">Rating Distribution</h2>
					<RatingDistribution
						counts={distCounts}
						label={`${name} players`}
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
										on={activeDistOnly}
										onChange={setActiveDistOnly}
										disabled={ratingMode === "ir" ? !activeHistogram : !canFilterActive}
									/>
								</span>
							</span>
						}
					/>
				</section>

				<section className="mb-6">
					<div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
						<h2 className="text-xl font-semibold">Rankings</h2>
					</div>
					<div className="mb-3 flex">
						<ActivePlayersOnlyToggle
							on={activeTableOnly}
							onChange={(v) => {
								setActiveTableOnly(v);
								setPage(0);
							}}
							disabled={!canFilterActive}
						/>
					</div>
					{visibleRankings.length === 0 ? (
						<p className="text-base text-white/70">
							No IR rankings for this character in this snapshot.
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
										<TableHeaderCell className="w-24 text-right">IR</TableHeaderCell>
										<TableHeaderCell className="w-24 text-right">RIP</TableHeaderCell>
									</TableHeadRow>
								</TableHead>
								<TableBody>
									{pageRows.map((r, i) => {
										const info = nameOf(r.steamid, r.name);
										const primary = info.primary || r.name || r.steamid;
										return (
											<TableRow
												key={`${r.steamid}-${r.ripOnly ? "rip" : "ir"}`}
												className="hover:bg-white/5"
											>
												<TableCell className="tabular-nums text-white">
													{activeTableOnly ? safePage * PAGE_SIZE + i + 1 : r.rank}
												</TableCell>
												<TableCell>
													<a
														href={`/uni2/player?id=${info.playerId}`}
														className="flex items-center gap-2.5 hover:underline"
													>
														{r.avatar ? (
															<img
																src={r.avatar}
																alt=""
																width={40}
																height={40}
																loading="lazy"
																className="h-8 w-8 shrink-0 bg-black/30 sm:h-10 sm:w-10"
															/>
														) : (
															<span className="flex h-8 w-8 shrink-0 items-center justify-center bg-black/30 sm:h-10 sm:w-10" />
														)}
														<span className="min-w-0 truncate">{primary}</span>
													</a>
												</TableCell>
												<TableCell className="text-right font-semibold tabular-nums">
													{r.ripOnly ? "-" : r.ir.toLocaleString()}
												</TableCell>
												<TableCell className="text-right tabular-nums">
													{r.rip != null ? r.rip.toLocaleString() : "-"}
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
				</section>

				<div className="mt-6 flex justify-center text-xs text-white/60">
					<LastUpdated epoch={generatedAt} />
				</div>
			</Uni2Main>
		</div>
	);
}

// A headline number in the page header: the stat card's label-then-value
// stack without the card around it.
function HeaderStat({ label, value }: { label: string; value: string }) {
	return (
		<div className="text-right">
			<div className="text-[10px] text-white/60 sm:text-sm">{label}</div>
			<div className="mt-0.5 text-base font-semibold tabular-nums text-white [text-shadow:0_2px_4px_rgba(0,0,0,0.6)] sm:text-2xl">
				{value}
			</div>
		</div>
	);
}

function CharacterPageSkeleton() {
	return (
		<Skeleton>
			<header className="relative mb-8 grid min-h-[140px] grid-cols-[auto_1fr] items-end gap-x-2 border-b border-white/10 sm:min-h-[180px]">
				<div className="relative z-10 col-start-1 row-start-1 pb-5">
					<SkeletonBlock className="h-10 w-40 max-w-full sm:h-[60px] sm:w-64" />
				</div>
				<div className="relative z-10 col-start-2 row-start-1 flex flex-col items-end justify-end gap-1 pb-5 text-right">
					{ACTIVE_UI_ENABLED && (
						<span className="inline-flex items-center gap-2">
							<SkeletonBlock radius={SkeletonBlockRadius.Full} className="h-5 w-9" />
							<SkeletonBlock className="h-4 w-28" />
						</span>
					)}
					<div className="flex items-end justify-end gap-2 sm:gap-8">
						{Array.from({ length: 3 }).map((_, i) => (
							<div key={i} className="text-right">
								<SkeletonBlock className="ml-auto h-[10px] w-12 sm:h-[14px] sm:w-16" />
								<SkeletonBlock className="ml-auto mt-0.5 h-4 w-14 sm:h-7 sm:w-20" />
							</div>
						))}
					</div>
				</div>
			</header>
			<section className="mb-6 border-b border-white/15 pb-6">
				<SkeletonBlock className="mb-3 h-7 w-44" />
				<IrDistributionSkeleton height={240} />
			</section>
			<section className="mb-6">
				<div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
					<SkeletonBlock className="h-7 w-24" />
				</div>
				<div className="mb-3 flex">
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
									<SkeletonBlock className="h-6 w-8" />
								</TableHeaderCell>
								<TableHeaderCell>
									<SkeletonBlock className="h-6 w-16" />
								</TableHeaderCell>
								<TableHeaderCell className="w-24">
									<SkeletonBlock className="ml-auto h-6 w-8" />
								</TableHeaderCell>
								<TableHeaderCell className="w-24">
									<SkeletonBlock className="ml-auto h-6 w-10" />
								</TableHeaderCell>
							</TableHeadRow>
						</TableHead>
						<TableBody>
							{Array.from({ length: 6 }).map((_, i) => (
								<TableRow key={i}>
									<TableCell>
										<SkeletonBlock className="h-5 w-6" />
									</TableCell>
									<TableCell>
										<div className="flex items-center gap-2.5">
											<SkeletonBlock
												radius={SkeletonBlockRadius.None}
												className="h-8 w-8 shrink-0 sm:h-10 sm:w-10"
											/>
											<SkeletonBlock className="h-5 w-40 max-w-full" />
										</div>
									</TableCell>
									<TableCell>
										<SkeletonBlock className="ml-auto h-5 w-10" />
									</TableCell>
									<TableCell>
										<SkeletonBlock className="ml-auto h-5 w-10" />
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
			</section>
			<div className="mt-6 flex justify-center">
				<SkeletonBlock className="h-4 w-32" />
			</div>
		</Skeleton>
	);
}
