"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
	Bar,
	CartesianGrid,
	ComposedChart,
	Line,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";
import type { IrHistogram } from "#src/uni2/domain/models/data";
import {
	useStatisticsData,
	type PopularityRow,
} from "#src/uni2/react/queries/useStatistics";
import { Uni2Navbar } from "#src/uni2/react/common/navbar";
import { Uni2Main } from "#src/uni2/react/common/page";
import { ACTIVE_UI_ENABLED } from "#src/uni2/domain/models/featureFlags";
import { LastUpdated } from "#src/uni2/react/common/last-updated";
import { Skeleton, SkeletonBlock, SkeletonBlockRadius } from "#src/common/react/Skeleton";
import { formatPercentage } from "#src/common/utils/percentageUtils";
import { InfoIcon } from "#src/common/react/InfoIcon";
import { ActivePlayersOnlyToggle } from "#src/uni2/react/common/ActivePlayersOnlyToggle";
import { ToggleSwitch } from "#src/common/react/ToggleSwitch";
import { Select } from "#src/common/react/Select";
import { Chip } from "#src/common/react/Chip";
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
import {
	characterById,
	characterIdFrom,
	type CharacterId,
} from "#src/uni2/domain/models/character";
import { ACTIVE_DEFINITION } from "#src/uni2/domain/data/copy";

// IR distribution charts, normalized to each series' own population (so a
// small character board compares against the whole pool), with a percentile
// curve read on the right axis. Two surfaces share the same bins:
// - IrDistribution: the single view on every leaderboard page (the board
//   being viewed, no controls).
// - Uni2Statistics: the separate statistics page with character comparison.

// Distinguishable series colors — no greens (UNI2 theme), all readable on
// the near-black page.
const CHAR_COLORS = [
	"#e4002b",
	"#a855f7",
	"#fbbf24",
	"#c084fc",
	"#22d3ee",
	"#fb923c",
	"#f472b6",
];

// Fixed histogram geometry, precomputed by the transform (step 2) and read
// from the dataset hook by each view.
export type HistogramGeometry = Pick<IrHistogram, "lo" | "width" | "count">;

export type RatingMode = "ir" | "rip";

// Build a fixed-bin histogram from raw rating values (used for RIP, which
// has no precomputed histogram in the published dataset).
export function histogramCounts(values: number[], geometry: HistogramGeometry): number[] {
	const { lo, width, count } = geometry;
	const counts = new Array<number>(count).fill(0);
	for (const v of values) {
		const idx = Math.min(count - 1, Math.max(0, Math.floor((v - lo) / width)));
		counts[idx]++;
	}
	return counts;
}

export function buildRatingHistogram(values: number[]): {
	geometry: HistogramGeometry;
	counts: number[];
} {
	if (values.length === 0) {
		return { geometry: { lo: 0, width: 1, count: 1 }, counts: [0] };
	}
	let max = 0;
	for (const v of values) if (v > max) max = v;
	const raw = max / 50;
	const mag = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
	let width = mag;
	for (const s of [1, 2, 2.5, 5, 10]) {
		if (mag * s >= raw) {
			width = mag * s;
			break;
		}
	}
	const lo = 0;
	const count = Math.max(1, Math.floor(max / width) + 1);
	return { geometry: { lo, width, count }, counts: histogramCounts(values, { lo, width, count }) };
}

// Share of the series in each bin (%) plus the cumulative percentile from
// the low end (%), both normalized by that series' own population.
function seriesStats(counts: number[]): { pct: number[]; cum: number[] } {
	const total = counts.reduce((a, b) => a + b, 0) || 1;
	let running = 0;
	const pct: number[] = [];
	const cum: number[] = [];
	for (const c of counts) {
		running += c;
		pct.push((c / total) * 100);
		cum.push((running / total) * 100);
	}
	return { pct, cum };
}

interface DistTooltipProps {
	active?: boolean;
	binWidth: number;
	ratingLabel: string;
	payload?: ReadonlyArray<{
		dataKey?: string | number;
		name?: string;
		value?: number | string;
		color?: string;
		// The full chart row behind the entry (edge, counts, percentile...).
		payload?: Record<string, number>;
	}>;
	label?: number | string;
}

function DistTooltip({ active, payload, label, binWidth, ratingLabel }: DistTooltipProps) {
	if (!active || !payload || payload.length === 0) return null;
	// The x axis carries bin centers; the label shows the bin's left edge.
	const edge = Number(label) - binWidth / 2;
	const num = (v: number | string | undefined): number =>
		typeof v === "number" ? v : Number(v ?? 0);
	const byKey = new Map(payload.map((p) => [String(p.dataKey ?? ""), p]));
	// Each bar carries its share; the count rides along as <key>__n and the
	// percentile line as <key>__cum.
	const bars = payload.filter((p) => {
		const k = String(p.dataKey ?? "");
		return !k.endsWith("__n") && !k.endsWith("__cum");
	});
	return (
		<div className="rounded-md border border-white/20 bg-[#12131c] px-3 py-2 text-xs shadow-lg">
			<div className="mb-1 font-bold text-white">
				{edge.toLocaleString()} - {(edge + binWidth).toLocaleString()} {ratingLabel}
			</div>
			{bars.map((p) => {
				const k = String(p.dataKey ?? "");
				// Counts ride on the row (only rendered series reach the
				// payload), so read them from the entry's data.
				return (
					<div key={k} className="flex items-center gap-1.5">
						<span
							className="h-2 w-2 shrink-0 rounded-sm"
							style={{ backgroundColor: p.color }}
						/>
						<span className="font-semibold text-white">{String(p.name ?? "")}:</span>
						<span className="text-white">
							{num(p.payload?.[`${k}__n`]).toLocaleString()} (
							{num(p.value).toFixed(1)}%)
						</span>
					</div>
				);
			})}
			{bars.map((p) => {
				const k = String(p.dataKey ?? "");
				const cum = byKey.get(`${k}__cum`);
				if (!cum) return null;
				return (
					<div key={`${k}__cum`} className="flex items-center gap-1.5">
						<span
							className="h-2 w-2 shrink-0 rounded-sm"
							style={{ backgroundColor: p.color }}
						/>
						<span className="font-semibold text-white">{String(cum.name ?? "")}:</span>
						<span className="text-white">{num(cum.value).toFixed(1)}%</span>
					</div>
				);
			})}
		</div>
	);
}

const tick = { fontSize: 10, fill: "rgba(255,255,255,0.55)" };
const axisLine = { stroke: "rgba(255,255,255,0.3)" };

function PercentileLegend({ color = "rgba(255,255,255,0.7)" }: { color?: string }) {
	return (
		<span className="flex items-center gap-1.5">
			<svg width="18" height="4" aria-hidden="true">
				<line
					x1="0"
					y1="2"
					x2="18"
					y2="2"
					stroke={color}
					strokeWidth="1.5"
					strokeDasharray="4 3"
				/>
			</svg>
			Percentile
		</span>
	);
}

// Regular, human-readable ticks for the IR axis: a 1/1.5/2/2.5/5/10-step
// grid covering [lo, hi] with roughly six labels.
function niceTicks(lo: number, hi: number): number[] {
	const target = Math.max(1, hi - lo) / 6;
	const mag = 10 ** Math.floor(Math.log10(target));
	let step = mag * 10;
	for (const s of [1, 1.5, 2, 2.5, 5, 10]) {
		if (mag * s >= target) {
			step = mag * s;
			break;
		}
	}
	const out: number[] = [];
	for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
	return out;
}

// Axis range fitted to the bins that actually hold entries across the shown
// series (falls back to the full range when everything is empty).
function visibleRange(
	countsList: number[][],
	{ lo: binLo, width: binWidth, count: binCount }: HistogramGeometry,
): { lo: number; hi: number } {
	let lo = Infinity;
	let hi = -Infinity;
	for (const counts of countsList) {
		counts.forEach((c, i) => {
			if (c > 0) {
				lo = Math.min(lo, binLo + i * binWidth);
				hi = Math.max(hi, binLo + (i + 1) * binWidth);
			}
		});
	}
	if (!Number.isFinite(lo)) {
		return { lo: binLo, hi: binLo + binCount * binWidth };
	}
	return { lo, hi };
}

function Axes({ lo, hi }: { lo: number; hi: number }) {
	return (
		<>
			<CartesianGrid vertical={false} stroke="rgba(255,255,255,0.08)" />
			<XAxis
				dataKey="center"
				type="number"
				domain={[lo, hi]}
				ticks={niceTicks(lo, hi)}
				allowDataOverflow
				tickFormatter={(v: number | string) => Number(v).toLocaleString()}
				tick={tick}
				tickLine={false}
				axisLine={axisLine}
			/>
			{/* Scales only: the tooltip carries the values, so the axes need
			    no gutter or labels of their own. */}
			<YAxis yAxisId="left" hide />
			<YAxis yAxisId="right" orientation="right" domain={[0, 100]} hide />
		</>
	);
}

// Single view for leaderboard/character pages: the rating spread of the
// board being viewed. No character comparison controls here — those live on
// /uni2/statistics.
export function RatingDistribution({
	counts,
	label,
	toggle,
	geometry,
	ratingLabel = "IR",
}: {
	counts: number[];
	label: string;
	toggle?: ReactNode;
	geometry: HistogramGeometry;
	ratingLabel?: string;
}) {
	const { lo: binLo, width: binWidth } = geometry;
	const { pct, cum } = seriesStats(counts);
	const chartData = pct.map((p, i) => ({
		edge: binLo + i * binWidth,
		center: binLo + i * binWidth + binWidth / 2,
		ir: p,
		ir__n: counts[i],
		ir__cum: cum[i],
	}));
	const { lo, hi } = visibleRange([counts], geometry);

	return (
		<section>
			<div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/70">
				<span className="flex items-center gap-1.5">
					<span className="h-3 w-3 rounded-sm bg-uni-accent" />
					{label}
				</span>
				<PercentileLegend />
				{toggle && <span>{toggle}</span>}
			</div>
			<div className="h-[240px] w-full">
				<ResponsiveContainer width="100%" height="100%">
					<ComposedChart
						data={chartData}
						margin={{ top: 8, right: 0, bottom: 4, left: 0 }}
					>
						<Axes lo={lo} hi={hi} />
						<Tooltip
							content={<DistTooltip binWidth={binWidth} ratingLabel={ratingLabel} />}
							cursor={{ fill: "rgba(255,255,255,0.06)" }}
						/>
						<Bar
							yAxisId="left"
							dataKey="ir"
							name={label}
							fill="#e4002b"
							fillOpacity={0.55}
							stroke="#e4002b"
							strokeWidth={1}
							isAnimationActive={false}
						/>
						<Line
							yAxisId="right"
							type="monotone"
							dataKey="ir__cum"
							name="Percentile"
							stroke="#e4002b"
							strokeWidth={1.2}
							strokeDasharray="4 3"
							dot={false}
							activeDot={false}
							isAnimationActive={false}
						/>
					</ComposedChart>
				</ResponsiveContainer>
			</div>
		</section>
	);
}

export const IrDistribution = RatingDistribution;

interface Series {
	key: string;
	// Full name for the legend and the share line ("Hyde players").
	label: string;
	// Short name for the percentile line ("Hyde").
	pctLabel: string;
	color: string;
	counts: number[];
}

// One row per bin: edge + <key> (share %) + <key>__cum (percentile %).
interface BinDatum {
	edge: number;
	[k: string]: number;
}

// Character popularity rows are derived in useStatisticsData (the data
// step); the table below only sorts and renders them.
function ShareBar({ pct, max }: { pct: number; max: number }) {
	return (
		<div
			className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10"
			aria-hidden="true"
		>
			<div
				className="h-full rounded-full bg-uni-accent"
				style={{ width: `${Math.min(100, (pct / max) * 100)}%` }}
			/>
		</div>
	);
}

type PopSortKey =
	| "rank"
	| "name"
	| "players"
	| "rankings"
	| "irPlayers"
	| "irRankings"
	| "games"
	| "winrate"
	| "mains";
type PopSort = { key: PopSortKey; dir: 1 | -1 };

// One rendered popularity row: the dataset row plus the mode-dependent values
// behind the Games and Winrate columns.
interface PopRow extends PopularityRow {
	rank: number;
	games: number;
	gamesPct: number;
	// Numeric winrate for sorting; -1 when there is nothing to sort by.
	winPct: number;
}

function SortTh({
	label,
	k,
	sort,
	setSort,
	className,
	hint,
}: {
	label: string;
	k: PopSortKey;
	sort: PopSort;
	setSort: (s: PopSort) => void;
	className?: string;
	hint?: string;
}) {
	const active = sort.key === k;
	return (
		<TableHeaderCell
			className={className}
			aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
		>
			<span className="inline-flex items-center gap-1.5">
				<button
					type="button"
					onClick={() =>
						setSort({ key: k, dir: active && sort.dir === -1 ? 1 : -1 })
					}
					className="inline-flex cursor-pointer items-center gap-1"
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
				{hint && <InfoIcon content={hint} label={`${label} explanation`} />}
			</span>
		</TableHeaderCell>
	);
}

function CharacterPopularity() {
	const { popularity, active, activeHistogram, activeUsage, irRankings, irPlayers, irByChar, activeIrByChar } =
		useStatisticsData();
	const [sort, setSort] = useState<PopSort>({ key: "players", dir: -1 });
	const [irOnly, setIrOnly] = useState(false);
	const [activeOnly, setActiveOnly] = useState(false);
	const activeOn = activeOnly && !!active && !!activeUsage;
	const rows = useMemo(() => {
		const activeRankings = activeUsage?.totalRankings ?? 0;
		const airPlayers = active?.ir ?? 0;
		const airTotal = active?.irRankings ?? 0;
		// Active IR rows per character (the active+IR intersection).
		const activeIr = (id: CharacterId): number | undefined => {
			const bins = activeHistogram?.chars[id];
			return bins
				? bins.reduce((a, b) => a + b, 0)
				: active?.chars[id];
		};
		// IR denominators: the active IR totals when the active filter is on,
		// otherwise the whole IR pool.
		const irPlayerTotal = activeOn ? airPlayers : irPlayers;
		const irRowTotal = activeOn ? airTotal : irRankings;
		const base: PopRow[] = popularity.map((p) => {
			const air = activeOn ? activeIr(p.id) : undefined;
			const usage = activeOn ? activeUsage?.byCharacter[p.id] : undefined;
			const irUsage = activeOn ? activeIrByChar?.[p.id] : irByChar?.[p.id];
			let players = p.players;
			let playerPct = p.playerPct;
			let entryPct = p.entryPct;
			let ir = p.ir;
			let irPlayerPct = p.irPlayerPct;
			let irPct = p.irPct;
			let games = p.matches;
			let wins = p.wins;
			let mains = p.mains;
			if (activeOn) {
				players = usage?.players ?? 0;
				playerPct = active?.total
					? (players / active.total) * 100
					: 0;
				entryPct = activeRankings
					? (players / activeRankings) * 100
					: 0;
				ir = air ?? 0;
				irPlayerPct = airPlayers ? (ir / airPlayers) * 100 : 0;
				irPct = airTotal ? (ir / airTotal) * 100 : 0;
				games = usage?.matches ?? 0;
				wins = usage?.wins ?? 0;
				mains = activeUsage?.mains[p.id] ?? 0;
			}
			if (irOnly) {
				// IR-only view: player/ranking counts come from the IR histogram.
				// Games/wins/mains come from actual IR-ranked player profiles
				// (and active+IR uses the active IR-ranked subset).
				const raw = activeOn ? (air ?? p.ir) : p.ir;
				players = raw;
				ir = raw;
				playerPct = irPlayerTotal ? (raw / irPlayerTotal) * 100 : 0;
				entryPct = irRowTotal ? (raw / irRowTotal) * 100 : 0;
				irPlayerPct = playerPct;
				irPct = entryPct;
				games = irUsage?.matches ?? (activeOn ? 0 : (p.irMatches ?? 0));
				wins = irUsage ? irUsage.wins : (activeOn ? undefined : p.irWins);
				mains = irUsage?.mains;
			}
			return {
				...p,
				players,
				playerPct,
				entryPct,
				ir,
				irPlayerPct,
				irPct,
				games,
				wins,
				mains,
				gamesPct: 0,
				winPct:
					wins !== undefined && games > 0
						? (wins / games) * 100
						: -1,
				rank: 0,
			};
		});
		// Game participation is the row's share of the shown games.
		const totalGames = base.reduce((a, p) => a + p.games, 0);
		const withPct = base.map((p) => ({
			...p,
			gamesPct: totalGames ? (p.games / totalGames) * 100 : 0,
		}));
		const val = (p: PopRow): number | string => {
			switch (sort.key) {
				case "rank":
				case "players":
					return p.players;
				case "name":
					return p.name;
				case "rankings":
					return p.entryPct;
				case "irPlayers":
					return p.ir;
				case "irRankings":
					return p.irPct;
				case "games":
					return p.games;
				case "winrate":
					return p.winPct;
				case "mains":
					return p.mains ?? -1;
			}
		};
		return [...withPct]
			.sort((a, b) => {
				const va = val(a);
				const vb = val(b);
				const c =
					typeof va === "string"
						? va.localeCompare(vb as string)
						: va - (vb as number);
				return sort.dir * c;
			})
			.map((p) => ({
				...p,
				rank: 1 + withPct.filter((q) => q.players > p.players).length,
			}));
	}, [
		sort,
		activeOnly,
		activeOn,
		irOnly,
		popularity,
		active,
		activeHistogram,
		activeUsage,
		irRankings,
		irPlayers,
	]);
	return (
		<section>
			<div className="mb-3 flex flex-wrap items-center justify-between gap-3">
				<h3 className="text-xl font-semibold">Character Popularity</h3>
			</div>
			<div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
				<ActivePlayersOnlyToggle
					on={activeOnly}
					onChange={setActiveOnly}
					disabled={!active || !activeHistogram || !activeUsage}
				/>
				<ToggleSwitch
					on={irOnly}
					onChange={setIrOnly}
					label="IR-ranked players only"
				/>
			</div>
			<div className="overflow-x-auto">
				<Table>
					<TableHead>
						<TableHeadRow>
							<SortTh
								label="Character"
								k="name"
								sort={sort}
								setSort={setSort}
								className="whitespace-nowrap"
							/>
							<SortTh
								label="Players"
								k="players"
								sort={sort}
								setSort={setSort}
								className="w-32 sm:w-48"
							/>
							<SortTh
								label="Games"
								k="games"
								sort={sort}
								setSort={setSort}
								className="w-32 sm:w-48"
							/>
							<SortTh
								label="Winrate"
								k="winrate"
								sort={sort}
								setSort={setSort}
								className="w-20 sm:w-28"
							/>
							<SortTh
								label="Mains"
								k="mains"
								sort={sort}
								setSort={setSort}
								className="w-20 sm:w-28"
								hint="The number of players who have the character as their most played in ranked"
							/>
							{/* Rankings and IR Rankings are hidden for now; their
							    row fields stay in PopularityRow so they can return. */}
						</TableHeadRow>
					</TableHead>
					<TableBody>
						{rows.map((p) => (
							<TableRow key={p.id} className="hover:bg-white/5">
								<TableCell className="whitespace-nowrap">
									<a
										href={`/uni2/characters/${p.id}`}
										className="flex items-center gap-2 whitespace-nowrap hover:underline"
									>
										<CharacterIcon
											characterId={p.id}
											className="h-8 w-8 sm:h-10 sm:w-10"
										/>
										{p.name}
									</a>
								</TableCell>
								<TableCell className="w-32 sm:w-48">
									<div className="flex items-baseline justify-between gap-2 text-xs sm:text-sm">
										<span className="tabular-nums text-white/50">
											{p.players.toLocaleString()}
										</span>
										<span className="font-semibold tabular-nums text-white">
											{p.playerPct.toFixed(1)}%
										</span>
									</div>
									<ShareBar pct={p.playerPct} max={100} />
								</TableCell>
								<TableCell className="w-32 sm:w-48">
									<div className="flex items-baseline justify-between gap-2 text-xs sm:text-sm">
										<span className="tabular-nums text-white/50">
											{p.games.toLocaleString()}
										</span>
										<span className="font-semibold tabular-nums text-white">
											{p.gamesPct.toFixed(1)}%
										</span>
									</div>
									<ShareBar pct={p.gamesPct} max={100} />
								</TableCell>
								<TableCell className="w-20 sm:w-28">
									{p.wins !== undefined ? (
										<div className="text-right text-xs font-semibold tabular-nums text-white sm:text-sm">
											{formatPercentage(p.wins ?? 0, p.games)}
										</div>
									) : (
										<div className="text-right text-xs tabular-nums text-white/40 sm:text-sm">
											--
										</div>
									)}
								</TableCell>
								<TableCell className="w-20 sm:w-28">
									{p.mains !== undefined ? (
										<div className="text-right text-xs font-semibold tabular-nums text-white sm:text-sm">
											{p.mains.toLocaleString()}
										</div>
									) : (
										<div className="text-right text-xs tabular-nums text-white/40 sm:text-sm">
											--
										</div>
									)}
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</div>
		</section>
	);
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
	return (
		<div className="relative rounded-lg border border-white/15 bg-white/[0.03] px-3 py-2 sm:px-4 sm:py-3">
			{hint && (
				<span className="absolute right-2.5 top-2.5 flex sm:right-3.5 sm:top-3.5">
					<InfoIcon content={hint} label={`${label} explanation`} />
				</span>
			)}
			<div className="pr-8 text-xs text-white/60 sm:text-sm">{label}</div>
			<div className="mt-0.5 text-xl font-semibold tabular-nums text-white sm:text-2xl">
				{value}
			</div>
		</div>
	);
}

// Loading placeholder for the IR distribution chart body: the legend row
// (series, percentile, active toggle when enabled) and the plot area at the
// real height, with bars standing in for the bins.
export function RatingDistributionSkeleton({ height = 240 }: { height?: number }) {
	const bars = [28, 42, 58, 74, 92, 78, 64, 46, 34, 22, 14];
	return (
		<div>
			<div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1">
				<span className="flex h-5 items-center gap-1.5">
					<SkeletonBlock className="h-3 w-3" />
					<SkeletonBlock className="h-4 w-20" />
				</span>
				<span className="flex h-5 items-center gap-1.5">
					<SkeletonBlock className="h-1 w-[18px]" />
					<SkeletonBlock className="h-4 w-16" />
				</span>
				<span className="inline-flex items-center gap-1.5">
					<SkeletonBlock radius={SkeletonBlockRadius.Full} className="h-9 w-12" />
					<SkeletonBlock radius={SkeletonBlockRadius.Full} className="h-9 w-14" />
				</span>
				{ACTIVE_UI_ENABLED && (
					<span className="inline-flex items-center gap-2">
						<SkeletonBlock radius={SkeletonBlockRadius.Full} className="h-5 w-9" />
						<SkeletonBlock className="h-4 w-28" />
					</span>
				)}
			</div>
			<div className="relative w-full" style={{ height }}>
				<div className="absolute inset-y-1 left-0 right-0 flex items-end gap-1.5 border-b border-white/10">
					{bars.map((h, i) => (
						<SkeletonBlock
							key={i}
							className="flex-1"
							style={{ height: `${h}%` }}
						/>
					))}
				</div>
			</div>
		</div>
	);
}

export const IrDistributionSkeleton = RatingDistributionSkeleton;

// The stat labels are static, so the skeleton keeps them as invisible text:
// each card reserves exactly the height the real (breakpoint-dependent, often
// wrapped) label needs, with the pulsing bars overlaid on top. Mirrors the
// labels in the real grid below.
const STAT_LABELS = [
	"Total Players",
	"Total Character Rankings",
	"IR Players",
	"IR Character Rankings",
	"IR Player Percentile",
	"IR Character Ranking Percentile",
];

function StatSkeleton({ label }: { label: string }) {
	return (
		<div className="relative rounded-lg border border-white/15 bg-white/[0.03] px-3 py-2 sm:px-4 sm:py-3">
			<div className="invisible pr-8 text-xs sm:text-sm">{label}</div>
			<div className="invisible mt-0.5 text-xl font-semibold tabular-nums sm:text-2xl">
				0
			</div>
			<SkeletonBlock className="absolute left-3 top-2 h-4 w-16 max-w-[calc(100%-1.5rem)] sm:left-4 sm:top-3 sm:h-5 sm:w-20 sm:max-w-[calc(100%-2rem)]" />
			<SkeletonBlock className="absolute bottom-2 left-3 h-7 w-20 max-w-[calc(100%-1.5rem)] sm:bottom-3 sm:left-4 sm:h-8 sm:w-24 sm:max-w-[calc(100%-2rem)]" />
		</div>
	);
}

// Loading placeholder mirroring the statistics page: the six stat cards, the
// distribution chart with its two pickers, the character popularity table at
// its real column widths and row geometry, and the last-updated line.
function StatisticsSkeleton() {
	return (
		<Skeleton>
			<div className="mb-6 flex flex-col gap-3 border-b border-white/15 pb-6">
				{ACTIVE_UI_ENABLED && (
					<div className="flex items-center gap-2">
						<SkeletonBlock radius={SkeletonBlockRadius.Full} className="h-5 w-9" />
						<SkeletonBlock className="h-4 w-28" />
					</div>
				)}
				<div className="grid grid-cols-2 gap-2 sm:gap-6 sm:grid-cols-3 lg:grid-cols-6">
					{STAT_LABELS.map((label) => (
						<StatSkeleton key={label} label={label} />
					))}
				</div>
			</div>
			<section className="mb-6">
				<SkeletonBlock className="mb-3 h-7 w-32" />
				<IrDistributionSkeleton height={300} />
				<div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3">
					<div className="flex items-center gap-2">
						<SkeletonBlock className="h-5 w-16" />
						<SkeletonBlock radius={SkeletonBlockRadius.Medium} className="h-9 w-[200px]" />
					</div>
					<div className="flex items-center gap-2">
						<SkeletonBlock className="h-5 w-14" />
						<SkeletonBlock radius={SkeletonBlockRadius.Medium} className="h-9 w-[200px]" />
					</div>
				</div>
			</section>
			<section>
				<div className="mb-3 flex flex-wrap items-center justify-between gap-3">
					<SkeletonBlock className="h-7 w-48" />
					<span className="inline-flex flex-wrap items-center gap-x-4 gap-y-2">
						{ACTIVE_UI_ENABLED && (
							<span className="inline-flex items-center gap-2">
								<SkeletonBlock radius={SkeletonBlockRadius.Full} className="h-5 w-9" />
								<SkeletonBlock className="h-4 w-24" />
							</span>
						)}
					</span>
				</div>
				<div className="overflow-x-auto">
					<Table>
						<TableHead>
							<TableHeadRow>
								<TableHeaderCell className="whitespace-nowrap">
									<SkeletonBlock className="h-7 w-24" />
								</TableHeaderCell>
								<TableHeaderCell className="w-32 sm:w-48">
									<SkeletonBlock className="h-7 w-16" />
								</TableHeaderCell>
								<TableHeaderCell className="w-32 sm:w-48">
									<SkeletonBlock className="h-7 w-14" />
								</TableHeaderCell>
								<TableHeaderCell className="w-20 sm:w-28">
									<SkeletonBlock className="h-7 w-16" />
								</TableHeaderCell>
								<TableHeaderCell className="w-20 sm:w-28">
									<SkeletonBlock className="h-7 w-14" />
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
											<SkeletonBlock className="h-6 w-24" />
										</div>
									</TableCell>
									<TableCell className="w-32 sm:w-48">
										<div className="flex items-baseline justify-between gap-2">
											<SkeletonBlock className="h-5 w-10" />
											<SkeletonBlock className="h-5 w-12" />
										</div>
										<SkeletonBlock radius={SkeletonBlockRadius.Full} className="mt-1 h-1.5 w-full" />
									</TableCell>
									<TableCell className="w-32 sm:w-48">
										<div className="flex items-baseline justify-between gap-2">
											<SkeletonBlock className="h-5 w-10" />
											<SkeletonBlock className="h-5 w-12" />
										</div>
										<SkeletonBlock radius={SkeletonBlockRadius.Full} className="mt-1 h-1.5 w-full" />
									</TableCell>
									<TableCell className="w-20 sm:w-28">
										<div className="flex items-baseline justify-between gap-2">
											<SkeletonBlock className="h-5 w-10" />
											<SkeletonBlock className="h-5 w-12" />
										</div>
									</TableCell>
									<TableCell className="w-20 sm:w-28">
										<div className="flex items-baseline justify-between gap-2">
											<SkeletonBlock className="h-5 w-10" />
											<SkeletonBlock className="h-5 w-12" />
										</div>
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</div>
			</section>
			<div className="mt-6 flex justify-center">
				<SkeletonBlock className="h-4 w-32" />
			</div>
		</Skeleton>
	);
}

export function Uni2Statistics() {
	const stats = useStatisticsData();
	// Two series at most: a main item and an optional comparison. More sets
	// on one chart get unreadable fast, so selection is by dropdown.
	const [primary, setPrimary] = useState<string>("all");
	const [compare, setCompare] = useState<string>("none");
	const [activeOnly, setActiveOnly] = useState(false);
	const [activeCardsOnly, setActiveCardsOnly] = useState(false);
	const [ratingMode, setRatingMode] = useState<RatingMode>("ir");

	const ripHistogram = useMemo(() => {
		const byCharValues = new Map<CharacterId, number[]>();
		const allValues: number[] = [];
		const byCharActiveValues = new Map<CharacterId, number[]>();
		const allActiveValues: number[] = [];
		for (const entry of Object.values(stats.rip.players)) {
			const isActive = stats.activeIds.has(entry.s);
			for (const [cid, score] of Object.entries(entry.c)) {
				if (!score) continue;
				const id = cid as CharacterId;
				allValues.push(score[0]);
				const list = byCharValues.get(id) ?? [];
				list.push(score[0]);
				byCharValues.set(id, list);
				if (isActive) {
					allActiveValues.push(score[0]);
					const alist = byCharActiveValues.get(id) ?? [];
					alist.push(score[0]);
					byCharActiveValues.set(id, alist);
				}
			}
		}
		const all = buildRatingHistogram(allValues);
		const chars: Partial<Record<CharacterId, number[]>> = {};
		const activeChars: Partial<Record<CharacterId, number[]>> = {};
		for (const [cid, values] of byCharValues) {
			chars[cid] = histogramCounts(values, all.geometry);
		}
		for (const [cid, values] of byCharActiveValues) {
			activeChars[cid] = histogramCounts(values, all.geometry);
		}
		return {
			geometry: all.geometry,
			all: all.counts,
			chars,
			activeAll: histogramCounts(allActiveValues, all.geometry),
			activeChars,
		};
	}, [stats.rip, stats.activeIds]);


	if (stats.isLoading) {
		return (
			<div className="uni2-root">
				<Uni2Navbar active="statistics" />
				<Uni2Main>
					<StatisticsSkeleton />
				</Uni2Main>
			</div>
		);
	}

	const {
		generatedAt,
		counts,
		characters,
		histogram,
		activeHistogram,
		active,
		activeUsage,
		irRankings,
		irPlayers,
	} = stats;
	const withoutIrPlayers = 100 * (1 - irPlayers / counts.playerbase);
	const withoutIrRankings = 100 * (1 - irRankings / counts.combos_pooled);
	const activeRankings = activeUsage?.totalRankings ?? 0;
	const activeCardStats =
		active && activeUsage
			? {
					totalPlayers: active.total,
					totalRankings: activeRankings,
					irPlayers: active.ir ?? 0,
					irRankings: active.irRankings ?? 0,
					irPlayerPct: active.total
						? 100 * (1 - (active.ir ?? 0) / active.total)
						: 0,
					irRankingPct: activeRankings
						? 100 * (1 - (active.irRankings ?? 0) / activeRankings)
						: 0,
				}
			: undefined;
	const cardsActive = activeCardsOnly && !!activeCardStats;
	const cards = cardsActive
		? {
				totalPlayers: activeCardStats.totalPlayers,
				totalRankings: activeCardStats.totalRankings,
				irPlayers: activeCardStats.irPlayers,
				irRankings: activeCardStats.irRankings,
				irPlayerPct: activeCardStats.irPlayerPct,
				irRankingPct: activeCardStats.irRankingPct,
			}
		: {
				totalPlayers: counts.playerbase,
				totalRankings: counts.combos_pooled,
				irPlayers,
				irRankings,
				irPlayerPct: withoutIrPlayers,
				irRankingPct: withoutIrRankings,
			};
	const overallCounts = histogram.all;
	const charOptions = characters.map((c) => ({
		id: c.id,
		label: c.name,
		icon: <CharacterIcon characterId={c.id} className="h-8 w-8" />,
	}));

	function changePrimary(key: string): void {
		setPrimary(key);
		if (compare === key) setCompare("none");
	}

	const activeHist = ratingMode === "ir" && activeOnly ? activeHistogram : undefined;
	const distGeometry: HistogramGeometry =
		ratingMode === "rip" ? ripHistogram.geometry : histogram;
	const { lo: binLo, width: binWidth, count: binCount } = distGeometry;

	const series: Series[] = [];
	let colorIdx = 0;  // palette position among the SHOWN characters, so the
	                   // two displayed series can never share a color
	for (const key of [primary, ...(compare !== "none" ? [compare] : [])]) {
		if (key === "all") {
			series.push({
				key: "all",
				label: "All Characters",
				pctLabel: "All Characters",
				color: CHAR_COLORS[colorIdx % CHAR_COLORS.length],
				counts:
					ratingMode === "rip"
						? (activeOnly ? ripHistogram.activeAll : ripHistogram.all)
						: activeHist
							? activeHist.all
							: overallCounts,
			});
			colorIdx += 1;
			continue;
		}
		const charId = characterIdFrom(key);
		const c = charId === undefined ? undefined : characterById(charId);
		if (c) {
			const ripCounts = activeOnly ? ripHistogram.activeChars[c.id] : ripHistogram.chars[c.id];
			series.push({
				key: `char-${c.id}`,
				label: `${c.name} players`,
				pctLabel: c.name,
				color: CHAR_COLORS[colorIdx % CHAR_COLORS.length],
				counts:
					ratingMode === "rip"
						? (ripCounts ?? new Array<number>(binCount).fill(0))
						: (activeHist
								? activeHist.chars[c.id]
								: histogram.chars[c.id]) ?? new Array<number>(binCount).fill(0),
			});
			colorIdx += 1;
		}
	}

	const chartData: BinDatum[] = Array.from({ length: binCount }, (_, i) => ({
		edge: binLo + i * binWidth,
		center: binLo + i * binWidth + binWidth / 2,
	}));
	const { lo, hi } = visibleRange(series.map((s) => s.counts), distGeometry);
	for (const s of series) {
		const { pct, cum } = seriesStats(s.counts);
		for (let i = 0; i < binCount; i++) {
			chartData[i][s.key] = pct[i];
			chartData[i][`${s.key}__n`] = s.counts[i];
			chartData[i][`${s.key}__cum`] = cum[i];
		}
	}

	return (
		<div className="uni2-root">
			<Uni2Navbar active="statistics" />
			<Uni2Main>
				<div className="mb-6 flex flex-col gap-3 border-b border-white/15 pb-6">
					{ACTIVE_UI_ENABLED && (
						<div className="flex items-center gap-2">
							<ActivePlayersOnlyToggle
								on={activeCardsOnly}
								onChange={setActiveCardsOnly}
								disabled={!activeCardStats}
							/>
							<InfoIcon
								content={ACTIVE_DEFINITION}
								label="Active players explanation"
							/>
						</div>
					)}
					<div className="grid grid-cols-2 gap-2 sm:gap-6 sm:grid-cols-3 lg:grid-cols-6">
						<Stat
							label="Total Players"
							value={cards.totalPlayers.toLocaleString()}
						/>
						<Stat
							label="Total Character Rankings"
							value={cards.totalRankings.toLocaleString()}
						/>
						<Stat
							label="IR Players"
							value={cards.irPlayers.toLocaleString()}
						/>
						<Stat
							label="IR Character Rankings"
							value={cards.irRankings.toLocaleString()}
						/>
						<Stat
							label="IR Player Percentile"
							value={`${cards.irPlayerPct.toFixed(1)}%`}
							hint={
								cardsActive
									? "Percentage of active players that any active IR player is ranked above."
									: "Percentage of players that any player with IR is ranked above."
							}
						/>
						<Stat
							label="IR Character Ranking Percentile"
							value={`${cards.irRankingPct.toFixed(1)}%`}
							hint={
								cardsActive
									? "Percentage of active character rankings that any active IR ranking is ranked above."
									: "Percentage of character rankings that any IR ranking is ranked above."
							}
						/>
					</div>
				</div>
				<section className="mb-6 border-b border-white/15 pb-6">
					<h3 className="mb-3 text-xl font-semibold">Rating Distribution</h3>

					<>
						<div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/70">
								{series.map((s) => (
									<span key={s.key} className="flex items-center gap-1.5">
										<span
											className="h-3 w-3 rounded-sm"
											style={{ backgroundColor: s.color }}
										/>
										{s.label}
									</span>
								))}
								<PercentileLegend />
							<span className="inline-flex items-center gap-1.5">
								<Chip active={ratingMode === "ir"} onClick={() => setRatingMode("ir")}>
									IR
								</Chip>
								<Chip active={ratingMode === "rip"} onClick={() => setRatingMode("rip")}>
									RIP
								</Chip>
							</span>
							<span className="inline-flex items-center gap-2 text-sm text-white">
								<ActivePlayersOnlyToggle
									on={activeOnly}
									onChange={setActiveOnly}
									disabled={!activeUsage || (ratingMode === "ir" && !activeHistogram)}
								/>
							</span>
							</div>
							<div className="h-[300px] w-full">
								<ResponsiveContainer width="100%" height="100%">
									<ComposedChart
										key={`${ratingMode}-${primary}-${compare}`}
										data={chartData}
										margin={{ top: 8, right: 0, bottom: 4, left: 0 }}
										barCategoryGap="15%"
									>
										<Axes lo={lo} hi={hi} />
										<Tooltip
											content={<DistTooltip binWidth={binWidth} ratingLabel={ratingMode === "ir" ? "IR" : "RIP"} />}
											cursor={{ fill: "rgba(255,255,255,0.06)" }}
											isAnimationActive={false}
											wrapperStyle={{ pointerEvents: "none" }}
										/>
										{series.map((s, i) => (
											<Bar
												key={`bar-${i}`}
												yAxisId="left"
												dataKey={s.key}
												name={s.label}
												fill={s.color}
												fillOpacity={0.5}
												stroke={s.color}
												strokeWidth={1}
												isAnimationActive={false}
											/>
										))}
										{series.map((s, i) => (
											<Line
												key={`line-${i}`}
												yAxisId="right"
												type="monotone"
												dataKey={`${s.key}__cum`}
												name={`${s.pctLabel} percentile`}
												stroke={s.color}
												strokeWidth={1.2}
												strokeDasharray="4 3"
												dot={false}
												activeDot={false}
												isAnimationActive={false}
											/>
										))}
									</ComposedChart>
								</ResponsiveContainer>
							</div>

							<div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-white/70">
								<Select
									label="Character"
									value={primary}
									options={[
										{ id: "all", label: "All" },
										...charOptions,
									]}
									onChange={changePrimary}
									// Never empty: clearing the main item falls back to All.
									onClear={
										primary !== "all" ? () => setPrimary("all") : undefined
									}
								/>
								<Select
									label="Compare"
									value={compare}
									options={[
										{ id: "none", label: "None" },
										...(primary !== "all"
											? [{ id: "all", label: "All" }]
											: []),
										...charOptions.filter((o) => String(o.id) !== primary),
									]}
									onChange={setCompare}
									onClear={
										compare !== "none"
											? () => setCompare("none")
											: undefined
									}
								/>
							</div>
						</>
				</section>

				<CharacterPopularity />
				<div className="mt-6 flex justify-center text-xs text-white/60">
					<LastUpdated epoch={generatedAt} />
				</div>
			</Uni2Main>
		</div>
	);
}
