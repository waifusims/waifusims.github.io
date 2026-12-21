"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
	autoUpdate,
	flip,
	offset,
	shift,
	size,
	useFloating,
} from "@floating-ui/react";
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
import type { IrHistogram } from "#react/uni2/data";
import {
	useStatisticsData,
	type PopularityRow,
} from "#react/uni2/queries/useStatistics";
import { CharIcon } from "#react/uni2/icons";
import { Uni2Navbar } from "#react/uni2/navbar";
import { Uni2Main } from "#react/uni2/page";
import { ACTIVE_UI_ENABLED } from "#react/uni2/flags";
import { ActiveSwitch, InfoIcon } from "#react/uni2/tooltip";
import { LastUpdated } from "#react/uni2/last-updated";
import { viewToSlug } from "#react/uni2/slugs";
import { winrate } from "#react/uni2/winrate";
import { Skeleton, SkeletonBlock } from "#react/uni2/skeleton";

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
type HistogramGeometry = Pick<IrHistogram, "lo" | "width" | "count">;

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

function DistTooltip({ active, payload, label, binWidth }: DistTooltipProps) {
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
				{edge.toLocaleString()} - {(edge + binWidth).toLocaleString()} IR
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

const tick = { fontSize: 11, fill: "rgba(255,255,255,0.55)" };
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
			<YAxis
				yAxisId="left"
				tickFormatter={(v: number | string) => `${Number(v)}%`}
				tick={tick}
				tickLine={false}
				axisLine={false}
				width={44}
			/>
			<YAxis
				yAxisId="right"
				orientation="right"
				domain={[0, 100]}
				tickFormatter={(v: number | string) => `${Number(v)}%`}
				tick={tick}
				tickLine={false}
				axisLine={false}
				width={44}
			/>
		</>
	);
}

// Single view for leaderboard pages: the IR spread of the board being
// viewed. No controls here — character comparisons live on /uni2/statistics.
export function IrDistribution({
	counts,
	label,
	toggle,
	geometry,
}: {
	counts: number[];
	label: string;
	toggle?: ReactNode;
	geometry: HistogramGeometry;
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
		<section className="mb-6 border-b border-white/15 pb-6">
			<div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/70">
				<span className="flex items-center gap-1.5">
					<span className="h-3 w-3 rounded-sm bg-uni-accent" />
					{label}
				</span>
				<PercentileLegend />
				{toggle && <span className="ml-auto">{toggle}</span>}
			</div>
			<div className="h-[240px] w-full">
				<ResponsiveContainer width="100%" height="100%">
					<ComposedChart
						data={chartData}
						margin={{ top: 8, right: 8, bottom: 4, left: 0 }}
					>
						<Axes lo={lo} hi={hi} />
						<Tooltip
							content={<DistTooltip binWidth={binWidth} />}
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

interface PickerOption {
	id: string;
	name: string;
	// Character name when the option is a character (drives the icon).
	char?: string;
}

// Themed dropdown: the trigger itself holds the current choice (with its
// character icon), an inline x that clears without opening the list, and the
// chevron; the list opens directly beneath the trigger (aligned to it) and
// closes on outside click or Escape.
function Picker({
	label,
	value,
	options,
	onChange,
	onClear,
}: {
	label: string;
	value: string;
	options: PickerOption[];
	onChange: (id: string) => void;
	onClear?: () => void;
}) {
	const [open, setOpen] = useState(false);
	const current = options.find((o) => o.id === value);
	const { refs, floatingStyles } = useFloating({
		open,
		onOpenChange: setOpen,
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

	return (
		<div className="flex items-center gap-2 text-sm">
			<span className="font-medium text-white">{label}:</span>
			<div className="relative">
				<div
					ref={(node) => {
						refs.setReference(node);
					}}
					className="relative flex h-9 w-[200px] items-center rounded-md border border-white/20 bg-white/5 transition-colors hover:bg-white/10 focus-within:border-white/50"
					onKeyDown={(e) => {
						if (e.key === "Escape") setOpen(false);
					}}
				>
					<button
						type="button"
						onClick={() => setOpen((v) => !v)}
						aria-haspopup="listbox"
						aria-expanded={open}
						aria-label={`${label}: ${current?.name ?? "None"}`}
						className="absolute inset-0 cursor-pointer rounded-md outline-none"
					/>
					<span className="pointer-events-none flex min-w-0 flex-1 items-center gap-2 pl-3 text-white">
						{current?.char && (
							<CharIcon
								name={current.char}
								base="/uni2/ir/chars/"
								className="h-6 w-6"
							/>
						)}
						<span className="truncate">{current?.name ?? "None"}</span>
					</span>
					{onClear && (
						<button
							type="button"
							aria-label={`Clear ${label.toLowerCase()}`}
							onClick={onClear}
							className="relative z-10 cursor-pointer rounded p-1 text-white/40 transition-colors hover:text-white"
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
					<svg
						viewBox="0 0 12 12"
						className={`pointer-events-none relative mr-2.5 h-3 w-3 shrink-0 text-white/50 transition-transform ${open ? "rotate-180" : ""}`}
						fill="none"
						stroke="currentColor"
						strokeWidth="1.5"
						aria-hidden="true"
					>
						<path d="M2 4l4 4 4-4" />
					</svg>
				</div>
				{open && (
					<>
						<div
							className="fixed inset-0 z-10"
							onClick={() => setOpen(false)}
							aria-hidden="true"
						/>
						<ul
							ref={(node) => {
							refs.setFloating(node);
						}}
							role="listbox"
							style={floatingStyles}
							className="z-20 max-h-72 overflow-y-auto rounded-md border border-white/20 bg-[#12131c] py-1 shadow-xl"
						>
							{options.map((o) => (
								<li key={o.id} role="option" aria-selected={o.id === value}>
									<button
										type="button"
										onClick={() => {
											onChange(o.id);
											setOpen(false);
										}}
										className={`flex min-h-[44px] w-full cursor-pointer items-center gap-2 py-1.5 pr-2.5 text-left text-sm text-white hover:bg-white/10 ${
											o.id === value ? "border-l-2 border-uni-accent pl-2" : "pl-2.5"
										}`}
									>
										{o.char && (
											<CharIcon
												name={o.char}
												base="/uni2/ir/chars/"
												className="h-8 w-8"
											/>
										)}
										{o.name}
									</button>
								</li>
							))}
						</ul>
					</>
				)}
			</div>
		</div>
	);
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
	| "winrate";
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
		<th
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
		</th>
	);
}

function CharacterPopularity() {
	const { popularity, active, activeHistogram, irRankings, irPlayers } =
		useStatisticsData();
	const [sort, setSort] = useState<PopSort>({ key: "players", dir: -1 });
	const [activeOnly, setActiveOnly] = useState(false);
	const [irOnly] = useState(false);
	const rows = useMemo(() => {
		const activeOn = activeOnly && !!active;
		const totalActive = Object.values(active?.chars ?? {}).reduce(
			(a, b) => a + b,
			0,
		);
		const airPlayers = active?.ir ?? 0;
		const airTotal = active?.irRankings ?? 0;
		// Active IR rows per character (the active+IR intersection).
		const activeIr = (id: number): number | undefined => {
			const bins = activeHistogram?.chars[String(id)];
			return bins ? bins.reduce((a, b) => a + b, 0) : undefined;
		};
		// IR denominators: the active IR totals when the active filter is on,
		// otherwise the whole IR pool.
		const irPlayerTotal = activeOn ? airPlayers : irPlayers;
		const irRowTotal = activeOn ? airTotal : irRankings;
		const base: PopRow[] = popularity.map((p) => {
			const air = activeOn ? activeIr(p.id) : undefined;
			let players = p.players;
			let playerPct = p.playerPct;
			let entryPct = p.entryPct;
			let ir = p.ir;
			let irPlayerPct = p.irPlayerPct;
			let irPct = p.irPct;
			let games = p.matches;
			let wins = p.wins;
			if (activeOn) {
				players = active?.chars[String(p.id)] ?? 0;
				playerPct = (players / (active?.total ?? 1)) * 100;
				entryPct = (players / (totalActive || 1)) * 100;
				ir = air ?? 0;
				irPlayerPct = airPlayers ? (ir / airPlayers) * 100 : 0;
				irPct = airTotal ? (ir / airTotal) * 100 : 0;
				// Games follow the active histogram when it has the character.
				games = air ?? p.matches;
			}
			if (irOnly) {
				// IR-only view: the histogram count is both the character's IR
				// player count and its IR row count.
				const raw = activeOn ? (air ?? p.ir) : p.ir;
				players = raw;
				games = raw;
				ir = raw;
				playerPct = irPlayerTotal ? (raw / irPlayerTotal) * 100 : 0;
				entryPct = irRowTotal ? (raw / irRowTotal) * 100 : 0;
				irPlayerPct = playerPct;
				irPct = entryPct;
				// No IR-specific win data yet: the winrate cell shows an em dash.
				wins = undefined;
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
				gamesPct: 0,
				winPct:
					wins !== undefined && p.matches
						? (wins / p.matches) * 100
						: -1,
				rank: 0,
			};
		});
		// Game participation is the row's share of the shown games: all ranked
		// matches, the active games, or the IR rows in the IR-only view.
		const totalGames = irOnly
			? irRowTotal
			: base.reduce((a, p) => a + p.games, 0);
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
		irOnly,
		popularity,
		active,
		activeHistogram,
		irRankings,
		irPlayers,
	]);
	return (
		<section className="mb-6">
			<div className="mb-3 flex flex-wrap items-center justify-between gap-3">
				<h3 className="text-xl font-semibold">Character Popularity</h3>
				<span className="inline-flex flex-wrap items-center gap-x-4 gap-y-2">
					<ActiveSwitch on={activeOnly} onChange={setActiveOnly} />
				</span>
			</div>
			<div className="overflow-x-auto">
				<table className="w-max min-w-full border-collapse text-left">
					<thead>
						<tr className="border-b border-white/25 text-lg font-bold text-white">
							<SortTh
								label="Character"
								k="name"
								sort={sort}
								setSort={setSort}
								className="whitespace-nowrap px-4 py-2.5"
							/>
							<SortTh
								label="Players"
								k="players"
								sort={sort}
								setSort={setSort}
								className="w-64 px-4 py-2.5"
								hint={
									irOnly
										? "Share of IR players who have a ranking on that character"
										: "Share of all players who have a ranking on that character"
								}
							/>
							<SortTh
								label="Games"
								k="games"
								sort={sort}
								setSort={setSort}
								className="w-64 px-4 py-2.5"
								hint={
									irOnly
										? "Share of IR character rankings"
										: "Share of ranked matches played on that character"
								}
							/>
							<SortTh
								label="Winrate"
								k="winrate"
								sort={sort}
								setSort={setSort}
								className="w-40 px-4 py-2.5"
								hint="Ranked wins out of ranked matches on that character"
							/>
							{/* Rankings and IR Rankings are hidden for now; their
							    row fields stay in PopularityRow so they can return. */}
						</tr>
					</thead>
					<tbody className="text-base">
						{rows.map((p) => (
							<tr key={p.id} className="border-b border-white/10 hover:bg-white/5">
								<td className="whitespace-nowrap px-4 py-2">
									<a
										href={`/uni2/leaderboards?board=${viewToSlug(p.id)}`}
										className="flex items-center gap-2 whitespace-nowrap hover:underline"
									>
										<CharIcon
											name={p.name}
											base="/uni2/ir/chars/"
											className="h-10 w-10"
										/>
										{p.name}
									</a>
								</td>
								<td className="w-64 px-4 py-2">
									<div className="flex items-baseline justify-between gap-2 text-sm">
										<span className="tabular-nums text-white/50">
											{p.players.toLocaleString()}
										</span>
										<span className="font-semibold tabular-nums text-white">
											{p.playerPct.toFixed(1)}%
										</span>
									</div>
									<ShareBar pct={p.playerPct} max={100} />
								</td>
								<td className="w-64 px-4 py-2">
									<div className="flex items-baseline justify-between gap-2 text-sm">
										<span className="tabular-nums text-white/50">
											{p.games.toLocaleString()}
										</span>
										<span className="font-semibold tabular-nums text-white">
											{p.gamesPct.toFixed(1)}%
										</span>
									</div>
									<ShareBar pct={p.gamesPct} max={100} />
								</td>
								<td className="w-40 px-4 py-2">
									{p.wins !== undefined ? (
										<div className="text-right text-sm font-semibold tabular-nums text-white">
											{winrate(p.matches, p.wins)}
										</div>
									) : (
										<div className="text-right text-sm tabular-nums text-white/40">
											--
										</div>
									)}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</section>
	);
}

const ACTIVE_DEF =
	"Players who have played a ranked match within the last 30 days";

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
	return (
		<div className="relative rounded-lg border border-white/15 bg-white/[0.03] px-4 py-3">
			{hint && (
				<span className="absolute right-3.5 top-3.5 flex">
					<InfoIcon content={hint} label={`${label} explanation`} />
				</span>
			)}
			<div className="pr-8 text-sm text-white/60">{label}</div>
			<div className="mt-0.5 text-2xl font-semibold tabular-nums text-white">
				{value}
			</div>
		</div>
	);
}

// Loading placeholder for the IR distribution chart body: the legend row
// (series, percentile, active toggle when enabled) and the plot area at the
// real height, with bars standing in for the bins.
export function IrDistributionSkeleton({ height = 240 }: { height?: number }) {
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
				{ACTIVE_UI_ENABLED && (
					<span className="ml-auto inline-flex items-center gap-2">
						<SkeletonBlock radius="full" className="h-5 w-9" />
						<SkeletonBlock className="h-4 w-28" />
					</span>
				)}
			</div>
			<div className="relative w-full" style={{ height }}>
				<div className="absolute inset-y-1 left-11 right-11 flex items-end gap-1.5 border-b border-white/10">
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
		<div className="relative rounded-lg border border-white/15 bg-white/[0.03] px-4 py-3">
			<div className="invisible pr-8 text-sm">{label}</div>
			<div className="invisible mt-0.5 text-2xl font-semibold tabular-nums">
				0
			</div>
			<SkeletonBlock className="absolute left-4 top-3 h-5 w-20 max-w-[calc(100%-2rem)]" />
			<SkeletonBlock className="absolute bottom-3 left-4 h-8 w-24 max-w-[calc(100%-2rem)]" />
		</div>
	);
}

// Loading placeholder mirroring the statistics page: last-updated line, the
// six stat cards, the distribution chart with its two pickers, and the
// character popularity table at its real column widths and row geometry.
function StatisticsSkeleton() {
	return (
		<Skeleton>
			<div className="mb-2 flex justify-end">
				<SkeletonBlock className="h-4 w-32" />
			</div>
			<div className="mb-6 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-6">
				{STAT_LABELS.map((label) => (
					<StatSkeleton key={label} label={label} />
				))}
			</div>
			<section className="mb-6">
				<SkeletonBlock className="mb-3 h-7 w-32" />
				<IrDistributionSkeleton height={300} />
				<div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3">
					<div className="flex items-center gap-2">
						<SkeletonBlock className="h-5 w-16" />
						<SkeletonBlock radius="md" className="h-9 w-[200px]" />
					</div>
					<div className="flex items-center gap-2">
						<SkeletonBlock className="h-5 w-14" />
						<SkeletonBlock radius="md" className="h-9 w-[200px]" />
					</div>
				</div>
			</section>
			<section className="mb-6">
				<div className="mb-3 flex flex-wrap items-center justify-between gap-3">
					<SkeletonBlock className="h-7 w-48" />
					<span className="inline-flex flex-wrap items-center gap-x-4 gap-y-2">
						{ACTIVE_UI_ENABLED && (
							<span className="inline-flex items-center gap-2">
								<SkeletonBlock radius="full" className="h-5 w-9" />
								<SkeletonBlock className="h-4 w-28" />
							</span>
						)}
						<span className="inline-flex items-center gap-2">
							<SkeletonBlock radius="full" className="h-5 w-9" />
							<SkeletonBlock className="h-4 w-24" />
						</span>
					</span>
				</div>
				<div className="overflow-x-auto">
					<table className="w-max min-w-full border-collapse text-left">
						<thead>
							<tr className="border-b border-white/25">
								<th className="w-16 px-4 py-2.5">
									<SkeletonBlock className="ml-auto h-7 w-10" />
								</th>
								<th className="whitespace-nowrap px-4 py-2.5">
									<SkeletonBlock className="h-7 w-24" />
								</th>
								<th className="w-64 px-4 py-2.5">
									<SkeletonBlock className="h-7 w-16" />
								</th>
								<th className="w-64 px-4 py-2.5">
									<SkeletonBlock className="h-7 w-14" />
								</th>
								<th className="w-40 px-4 py-2.5">
									<SkeletonBlock className="h-7 w-16" />
								</th>
							</tr>
						</thead>
						<tbody className="text-base">
							{Array.from({ length: 6 }).map((_, i) => (
								<tr key={i} className="border-b border-white/10">
									<td className="w-16 px-4 py-2">
										<SkeletonBlock className="ml-auto h-6 w-12" />
									</td>
									<td className="whitespace-nowrap px-4 py-2">
										<div className="flex items-center gap-2">
											<SkeletonBlock
												radius="none"
												className="h-10 w-10 shrink-0"
											/>
											<SkeletonBlock className="h-6 w-24" />
										</div>
									</td>
									<td className="w-64 px-4 py-2">
										<div className="flex items-baseline justify-between gap-2">
											<SkeletonBlock className="h-5 w-10" />
											<SkeletonBlock className="h-5 w-12" />
										</div>
										<SkeletonBlock radius="full" className="mt-1 h-1.5 w-full" />
									</td>
									<td className="w-64 px-4 py-2">
										<div className="flex items-baseline justify-between gap-2">
											<SkeletonBlock className="h-5 w-10" />
											<SkeletonBlock className="h-5 w-12" />
										</div>
										<SkeletonBlock radius="full" className="mt-1 h-1.5 w-full" />
									</td>
									<td className="w-40 px-4 py-2">
										<div className="flex items-baseline justify-between gap-2">
											<SkeletonBlock className="h-5 w-10" />
											<SkeletonBlock className="h-5 w-12" />
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			</section>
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


	if (stats.isLoading) {
		return (
			<div className="uni2-root">
				<Uni2Main>
					<Uni2Navbar active="statistics" />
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
		irRankings,
		irPlayers,
	} = stats;
	const { lo: binLo, width: binWidth, count: binCount } = histogram;
	// All Characters distribution: every (player, character) IR pooled.
	const overallCounts = histogram.all;

	function changePrimary(key: string): void {
		setPrimary(key);
		if (compare === key) setCompare("none");
	}

	const withoutIrPlayers = 100 * (1 - irPlayers / counts.playerbase);
	const withoutIrRankings = 100 * (1 - irRankings / counts.combos_pooled);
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
					activeOnly && activeHistogram
						? activeHistogram.all
						: overallCounts,
			});
			colorIdx += 1;
			continue;
		}
		const c = characters.find((ch) => ch.id === Number(key));
		if (c) {
			series.push({
				key: `char-${c.id}`,
				label: `${c.name} players`,
				pctLabel: c.name,
				color: CHAR_COLORS[colorIdx % CHAR_COLORS.length],
				counts:
					(activeOnly && activeHistogram
						? activeHistogram.chars[String(c.id)]
						: histogram.chars[String(c.id)]) ??
					new Array<number>(binCount).fill(0),
			});
			colorIdx += 1;
		}
	}

	const chartData: BinDatum[] = Array.from({ length: binCount }, (_, i) => ({
		edge: binLo + i * binWidth,
		center: binLo + i * binWidth + binWidth / 2,
	}));
	const { lo, hi } = visibleRange(series.map((s) => s.counts), histogram);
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
			<Uni2Main>
				<Uni2Navbar active="statistics" />
				<div className="mb-2 flex justify-end text-xs text-white/60">
					<LastUpdated epoch={generatedAt} />
				</div>
				<div className="mb-6 flex flex-col gap-6">
					<div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-6">
						<Stat label="Total Players" value={counts.playerbase.toLocaleString()} />
						<Stat label="Total Character Rankings" value={counts.combos_pooled.toLocaleString()} />
						<Stat label="IR Players" value={irPlayers.toLocaleString()} />
						<Stat label="IR Character Rankings" value={irRankings.toLocaleString()} />
						<Stat
							label="IR Player Percentile"
							value={`${withoutIrPlayers.toFixed(1)}%`}
							hint="Percentage of players that any player with IR is ranked above."
						/>
						<Stat
							label="IR Character Ranking Percentile"
							value={`${withoutIrRankings.toFixed(1)}%`}
							hint="Percentage of character rankings that any IR ranking is ranked above."
						/>
					</div>
					{ACTIVE_UI_ENABLED && active && (
						<div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-6">
							<Stat label="Total Active Players" value={active.total.toLocaleString()} hint={ACTIVE_DEF} />
							<Stat label="Active Character Rankings" value={Object.values(active.chars).reduce((a, b) => a + b, 0).toLocaleString()} />
							<Stat label="Active IR Players" value={(active.ir ?? 0).toLocaleString()} />
							<Stat label="Active IR Character Rankings" value={(active.irRankings ?? 0).toLocaleString()} />
							<Stat label="Active IR Player Percentile" value={`${(100 * (1 - (active.ir ?? 0) / active.total)).toFixed(1)}%`} hint="Percentage of active players that any active IR player is ranked above." />
							<Stat label="Active IR Character Ranking Percentile" value={`${(100 * (1 - (active.irRankings ?? 0) / active.total)).toFixed(1)}%`} hint="Percentage of active character rankings that any active IR ranking is ranked above." />
						</div>
					)}
				</div>
				<section className="mb-6">
					<h3 className="mb-3 text-xl font-semibold">IR Distribution</h3>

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
							<span className="ml-auto inline-flex items-center gap-2 text-sm text-white">
								<ActiveSwitch on={activeOnly} onChange={setActiveOnly} />
							</span>
							</div>
							<div className="h-[300px] w-full">
								<ResponsiveContainer width="100%" height="100%">
									<ComposedChart
										key={`${primary}-${compare}`}
										data={chartData}
										margin={{ top: 8, right: 8, bottom: 4, left: 0 }}
										barCategoryGap="15%"
									>
										<Axes lo={lo} hi={hi} />
										<Tooltip
											content={<DistTooltip binWidth={binWidth} />}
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
								<Picker
									label="Character"
									value={primary}
									options={[
										{ id: "all", name: "All" },
										...characters.map((c) => ({
											id: String(c.id),
											name: c.name,
											char: c.name,
										})),
									]}
									onChange={changePrimary}
									// Never empty: clearing the main item falls back to All.
									onClear={
										primary !== "all" ? () => setPrimary("all") : undefined
									}
								/>
								<Picker
									label="Compare"
									value={compare}
									options={[
										{ id: "none", name: "None" },
										...(primary !== "all"
											? [{ id: "all", name: "All" }]
											: []),
										...characters
											.filter((c) => String(c.id) !== primary)
											.map((c) => ({
												id: String(c.id),
												name: c.name,
												char: c.name,
											})),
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
			</Uni2Main>
		</div>
	);
}
