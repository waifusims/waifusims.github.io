"use client";

import { useEffect, useState } from "react";
import {
	CHARACTERS,
	CharacterId,
	fullArtPath,
	selectPath,
} from "#src/uni2/domain/models/character";
import { Uni2Navbar } from "#src/uni2/react/common/navbar";
import { FadeInImage } from "#src/uni2/react/common/FadeInImage";
import { Uni2Main } from "#src/uni2/react/common/page";

// The in-game grid positions, read from grpdat/CSel/CSelAnim.ini and sorted
// by (row, column): 14 slots per row, two rows. Indexes are CHARACTERS ids.
const GRID_ORDER = [
	11, 23, 24, 12, 8, 2, 0, 1, 3, 9, 13, 21, 22, 14,
	26, 20, 19, 10, 6, 4, 16, 17, 5, 7, 15, 18, 25, 27,
];
const GRID_CHARACTERS = GRID_ORDER.map((i) => CHARACTERS[i]);

// Per-character framing of the full art. The shared rule frames every
// illustration as a bust (art height 107% of the frame width, top at the
// frame top), so `zoom` (around the top right corner) and `offsetY` (% of the
// art's height) are only overrides for outliers.
interface ArtPlacement {
	zoom?: number;
	offsetX?: number;
	offsetY?: number;
}
const DEFAULT_ART: Required<ArtPlacement> = { zoom: 1, offsetX: 0, offsetY: 0 };
const ART_PLACEMENT: Partial<Record<CharacterId, ArtPlacement>> = {
	[CharacterId.Hyde]: { offsetX: -41.7, offsetY: -11.8 },
	[CharacterId.Linne]: { zoom: 0.7, offsetX: 15.9, offsetY: 1.6 },
	[CharacterId.Waldstein]: { offsetX: 35, offsetY: -20 },
	[CharacterId.Carmine]: { zoom: 0.9, offsetX: -25.2, offsetY: -1.5 },
	[CharacterId.Orie]: { offsetX: 6.2, offsetY: -19.1 },
	[CharacterId.Gordeau]: { zoom: 1.4, offsetX: 27.5, offsetY: -37.6 },
	[CharacterId.Merkava]: { offsetX: 14.3, offsetY: -22.3 },
	[CharacterId.Vatista]: { zoom: 1.2, offsetX: 56.2, offsetY: -34.6 },
	[CharacterId.Seth]: { zoom: 0.8, offsetX: 17, offsetY: 0.2 },
	[CharacterId.Yuzuriha]: { zoom: 1.1, offsetX: 47.5, offsetY: -33.3 },
	[CharacterId.Hilda]: { zoom: 0.8, offsetX: 5, offsetY: -5.1 },
	[CharacterId.Eltnum]: { zoom: 0.9, offsetX: 6.1, offsetY: -10.8 },
	[CharacterId.Nanase]: { offsetX: 22, offsetY: -13.5 },
	[CharacterId.Byakuya]: { zoom: 0.95, offsetX: 10.3, offsetY: -13 },
	[CharacterId.Akatsuki]: { zoom: 0.9, offsetX: -32, offsetY: -0.3 },
	[CharacterId.Chaos]: { zoom: 0.9, offsetX: -10, offsetY: 0.4 },
	[CharacterId.Wagner]: { zoom: 0.8, offsetX: -8.4, offsetY: 2.3 },
	[CharacterId.Enkidu]: { zoom: 0.85, offsetX: -0.3, offsetY: -1.5 },
	[CharacterId.Londrekia]: { offsetX: 15.4, offsetY: -12.6 },
	[CharacterId.Tsurugi]: { zoom: 0.95, offsetX: 10.8, offsetY: -11.7 },
	[CharacterId.Uzuki]: { zoom: 1.3, offsetX: 32.2, offsetY: -34.9 },
	[CharacterId.Mika]: { zoom: 1.4, offsetX: 39.4, offsetY: -62.7 },
	[CharacterId.Kaguya]: { zoom: 0.9, offsetX: -1.6, offsetY: -15.2 },
	[CharacterId.Kuon]: { zoom: 1.4, offsetX: 43.7, offsetY: -57.9 },
	[CharacterId.Phonon]: { zoom: 0.9, offsetX: 4.5, offsetY: -8.4 },
	[CharacterId.Ogre]: { zoom: 0.9, offsetX: 8.8, offsetY: -6.2 },
	[CharacterId.Izumi]: { zoom: 1.2, offsetX: 28, offsetY: -32.3 },
	[CharacterId.Zohar]: { offsetX: 10.6, offsetY: -22.8 },
};

// Background diamond outlines, in the 1280x720 reference frame: nine of
// them, one large in the center over the title and four on each side. Every
// diamond has the same shape (the in-game diamond sprite's 200:126 ratio),
// the sides are NOT mirrored - each starts at a different point of the same
// size pattern (read from the reference, from the middle outwards) - and all
// of them are smaller than the center one and fully on screen.
const DIAMOND_ASPECT = 200 / 126;
// The measured vertical center of the title's cap band in the 1280x720
// frame. The chain is shifted below so its painted bounding box centers
// exactly on this line - the pattern is asymmetric (big diamonds sit higher
// than the small ones reach lower), so centering the nominal coordinates
// would leave it visibly off.
const TITLE_CY = 108;
const CENTER_DIAMOND = { cx: 640, cy: TITLE_CY, hw: 110 };
const DIAMOND_SIZE = { large: 0.72, medium: 0.55, small: 0.36 } as const;
type DiamondSize = keyof typeof DIAMOND_SIZE;
interface SideDiamond {
	/** Signed vertical offset, as a fraction of the diamond's half-height. */
	dy: number;
	size: DiamondSize;
}
const LEFT_DIAMONDS: SideDiamond[] = [
	{ dy: 0.5, size: "medium" },
	{ dy: -0.4, size: "large" },
	{ dy: 0.28, size: "small" },
	{ dy: -0.15, size: "medium" },
];
const RIGHT_DIAMONDS: SideDiamond[] = [
	{ dy: -0.5, size: "large" },
	{ dy: 0.4, size: "medium" },
	{ dy: -0.28, size: "small" },
	{ dy: 0.15, size: "medium" },
];
// The gap next to the center diamond is wider, the rest tight - and the
// sizes above are chosen so the whole chain fits inside the screen. Each
// side has its own gaps because they are tuned separately.
const LEFT_GAPS = [12, -11, 1, 12];
const RIGHT_GAPS = [8, -15, 1, 8];

// Stroke from the three diamond sprites in the game atlas (194/93/56 px wide
// with ~8.6/5.8/5.1 px lines): a fixed base plus a share of the size.
function diamondStroke(hw: number) {
	return 3.7 + hw * 0.051;
}

function sideDiamonds(pattern: SideDiamond[], gaps: number[]) {
	const out: { dx: number; cy: number; hw: number; hh: number }[] = [];
	let edge = CENTER_DIAMOND.hw;
	pattern.forEach((d, i) => {
		const hw = CENTER_DIAMOND.hw * DIAMOND_SIZE[d.size];
		const hh = hw / DIAMOND_ASPECT;
		const dx = edge + gaps[i] + hw;
		out.push({
			dx,
			cy: CENTER_DIAMOND.cy + d.dy * hh,
			hw,
			hh,
		});
		edge = dx + hw;
	});
	return out;
}

const DIAMONDS_RAW = [
	{ ...CENTER_DIAMOND, hh: CENTER_DIAMOND.hw / DIAMOND_ASPECT },
	...sideDiamonds(LEFT_DIAMONDS, LEFT_GAPS).map((d) => ({ ...d, cx: CENTER_DIAMOND.cx - d.dx })),
	...sideDiamonds(RIGHT_DIAMONDS, RIGHT_GAPS).map((d) => ({ ...d, cx: CENTER_DIAMOND.cx + d.dx })),
];
const CHAIN_SHIFT_Y =
	TITLE_CY -
	(Math.min(...DIAMONDS_RAW.map((d) => d.cy - d.hh)) +
		Math.max(...DIAMONDS_RAW.map((d) => d.cy + d.hh))) /
		2;
const DIAMONDS = DIAMONDS_RAW.map((d) => ({ ...d, cy: d.cy + CHAIN_SHIFT_Y }));

function diamondPoints(cx: number, cy: number, hw: number, hh: number) {
	return `${cx},${cy - hh} ${cx + hw},${cy} ${cx},${cy + hh} ${cx - hw},${cy}`;
}

const DIAMOND_POLYGONS = DIAMONDS.map((d) => (
	<polygon
		key={`${d.cx}-${d.cy}`}
		points={diamondPoints(d.cx, d.cy, d.hw, d.hh)}
		fill="none"
		stroke="currentColor"
		strokeWidth={diamondStroke(d.hw)}
	/>
));

// The 1P cursor: a red frame around the tile plus the "1P" label in its top
// left corner, white with a red outline (the game's own colors).
const CURSOR_RED = "#f54040";
const CURSOR_LABEL_SHADOW = [
	"0.06cqw 0 0 #b3151d",
	"-0.06cqw 0 0 #b3151d",
	"0 0.06cqw 0 #b3151d",
	"0 -0.06cqw 0 #b3151d",
	"0.05cqw 0.05cqw 0 #b3151d",
	"-0.05cqw 0.05cqw 0 #b3151d",
	"0.05cqw -0.05cqw 0 #b3151d",
	"-0.05cqw -0.05cqw 0 #b3151d",
	"0 0 0.35cqw rgba(0,0,0,0.5)",
].join(", ");

// Character select. From `sm` up it is laid out like the in-game screen, a
// 1280x720 frame:
//   - the grid is 14x2 tiles of 48x128, centered, its bottom 38px up,
//   - the name sits above the grid, starting just left of it, with the rule,
//   - the title block and paragraph are centered above it, behind the art,
//   - the 1P art is anchored with its right edge at the grid's middle.
// The frame is a fixed 1280px (centered and clipped, never scaled down) and
// everything inside it sizes in `cqw` of it, so the composition never shrinks.
// Below `sm` the screen is dropped: the same pieces stack in flow and the
// grid wraps at 7 columns, because a 1280-wide composition cannot be read on
// a phone.
export function CharacterSelectPage() {
	const [selected, setSelected] = useState<CharacterId | null>(null);

	// The full-body art only renders from `sm` up; the phone layout drops it
	// entirely. Preload it on desktop once the page's own images have loaded,
	// so hovering a tile shows the character immediately without phones paying
	// for images they never display.
	useEffect(() => {
		const desktop = window.matchMedia("(min-width: 640px)");
		const preloaded = new Map<string, HTMLImageElement>();
		function preload(): void {
			if (!desktop.matches) return;
			for (const c of CHARACTERS) {
				const src = fullArtPath(c.id);
				if (!src || preloaded.has(src)) continue;
				const img = new Image();
				img.fetchPriority = "low";
				img.src = src;
				preloaded.set(src, img);
			}
		}
		if (document.readyState === "complete") preload();
		else window.addEventListener("load", preload, { once: true });
		desktop.addEventListener("change", preload);
		return () => {
			window.removeEventListener("load", preload);
			desktop.removeEventListener("change", preload);
		};
	}, []);

	const character = selected
		? (CHARACTERS.find((c) => c.id === selected) ?? null)
		: null;
	const art = character ? fullArtPath(character.id) : undefined;
	const placement = character
		? { ...DEFAULT_ART, ...ART_PLACEMENT[character.id] }
		: DEFAULT_ART;

	return (
		<div className="uni2-root">
			<div className="relative z-50">
				<Uni2Navbar active="characters" />
			</div>
			<Uni2Main>
				{/* Full-bleed and clipped only horizontally, so the 1P art can
				    bleed up behind the navbar and off the left edge instead of
				    being cut by the page padding. The section fills exactly the
				    viewport remainder (navbar h-10/sm:h-14 + mb-4 + border + main
				    pt-2 above it; -mb-8 eats main's pb-8), so the art is cut at
				    the real screen edge, not at an invisible boundary. */}
				<section className="relative left-1/2 -mb-8 min-h-[calc(100dvh-4.0625rem)] w-screen -translate-x-1/2 overflow-x-clip sm:min-h-[max(calc(100dvh-5.0625rem),720px)]">
					<div className="relative z-10 mx-auto flex w-full max-w-[1280px] flex-col items-center gap-1 px-4 pb-8 pt-0 [container-type:inline-size] sm:left-1/2 sm:w-[1280px] sm:max-w-none sm:-translate-x-1/2 sm:gap-0 sm:px-0 sm:py-0 sm:aspect-video sm:absolute sm:top-0 sm:block">
						{/* Diamond outlines behind the logo, drawn at the game's
						    proportions (the big one is 1.59:1 like the in-game
						    diamond, the infinity one flatter), each with the inner
						    copy at 87% like the game's double outline. */}
						<svg
							viewBox="0 0 1280 720"
							preserveAspectRatio="xMidYMin meet"
							aria-hidden="true"
							className="pointer-events-none absolute inset-0 z-0 hidden h-full w-full overflow-visible text-white/20 sm:block"
						>
							{DIAMOND_POLYGONS}
						</svg>

						{/* Title block, behind the art. Sized from the game's own glyph atlas
						    (cap height 42px, subtitle 8px, paragraph 7px at 1x), placed on
						    the cap band y 122..167 of the 1280x720 frame. */}
						<div className="flex flex-col items-center text-center sm:absolute sm:inset-x-0 sm:top-[4.2cqw] sm:z-0">
							<div className="text-[10px] font-bold tracking-[0.08em] text-white sm:translate-y-[10px] sm:text-[1.4cqw]">
								UNDER NIGHT IN-BIRTH II Sys:Celes
							</div>
							<div className="relative w-full">
								{/* Below sm the chain is a band centered on the title itself
								    (the layout is stacked in flow there, so it can't use the
								    1280x720 frame coordinates). It is drawn wider than the
								    screen and brighter, because at phone widths the strokes
								    would otherwise shrink to hairlines. */}
								<svg
									viewBox="0 8 1280 200"
									preserveAspectRatio="xMidYMid meet"
									aria-hidden="true"
									className="pointer-events-none absolute left-1/2 top-[calc(50%+3px)] z-0 aspect-[1280/200] w-[190%] max-w-none -translate-x-1/2 -translate-y-1/2 text-white/20 sm:hidden"
								>
									{DIAMOND_POLYGONS}
								</svg>
								<h1 className="mt-[-4px] whitespace-nowrap text-[32px] font-medium uppercase leading-none tracking-[0.03em] [word-spacing:0.25em] text-white sm:mt-[0.15cqw] sm:text-[4.92cqw]">
									Character Select
								</h1>
							</div>
						</div>

						{/* The select screen's own paragraph, kept above the art. */}
						<p className="mx-auto -mt-[4px] w-[80%] max-w-[420px] text-center text-[8px] leading-[1.5] text-white/60 sm:absolute sm:inset-x-0 sm:top-[11.3cqw] sm:z-0 sm:mt-0 sm:w-[26cqw] sm:max-w-none sm:text-[0.86cqw]">
							Choose a character that responds to the direction of your soul.
							<br />
							Of course, you may decide according to the mood of the day.
						</p>

						{/* 1P art only; 2P's side is not drawn. It sits above the
						    title block (the diamonds and text), below the grid and
						    below the navbar, and spans the whole viewport so it is
						    only cut at the real screen edges - never at the padding
						    between the navbar and the content. */}
						{character && art && (
							<div className="pointer-events-none absolute -top-6 z-20 hidden overflow-hidden sm:block sm:left-1/2 sm:h-[max(calc(100dvh-3.5625rem),744px)] sm:w-screen sm:-translate-x-1/2">
								<FadeInImage
									key={character.id}
									src={art}
									alt=""
									className="absolute right-[min(50%,calc(100%_-_640px))] top-0 w-auto max-w-none"
									style={{
										height: "max(1370px, 100%)",
										transform: `translate(${placement.offsetX}%, ${placement.offsetY}%) scale(${placement.zoom})`,
										transformOrigin: "100% 0",
									}}
								/>
							</div>
						)}

						{/* Name + portrait grid. From sm up the geometry is the
						    game's: 48x128 tiles with 2px column and 4px row gaps,
						    698px grid, bottom 38px up in the frame. */}
						<div className="relative z-30 flex w-[min(698px,100%)] flex-col sm:absolute sm:top-[47.36%] sm:left-1/2 sm:w-[min(698px,calc(100vw-2rem))] sm:-translate-x-1/2">
							<div className="w-full sm:absolute sm:bottom-full sm:left-0 sm:pb-[4.45cqw]">
								<div className="relative mb-[8px] h-[28px] w-full sm:mb-0 sm:h-[3.8cqw]">
									{character && (
										<div className="absolute bottom-0 left-0 h-[2px] w-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.8)] sm:left-[max(-3.3cqw,calc(357px-50vw))] sm:h-[0.16cqw] sm:min-h-px sm:w-[29.1cqw]" />
									)}
									<div className="absolute bottom-[0.45cqw] left-0 max-w-none truncate text-[24px] font-extrabold uppercase leading-none tracking-[0.02em] text-white [text-shadow:0_2px_4px_rgba(0,0,0,0.6)] sm:left-[max(-0.7cqw,calc(357px-50vw))] sm:text-[3.75cqw]">
										{character?.name}
									</div>
								</div>
							</div>

							<div className="grid grid-cols-[repeat(auto-fill,48px)] justify-center gap-x-[2px] gap-y-[4px] sm:gap-y-[0.3125cqw]">
								{GRID_CHARACTERS.map((c) => {
									const active = c.id === selected;
									return (
										<a
											key={c.id}
											href={`/uni2/characters/${c.id}`}
											aria-label={c.name}
											onMouseEnter={() => setSelected(c.id)}
											onFocus={() => setSelected(c.id)}
											className="relative block aspect-[3/8]"
										>
											<img
												src={selectPath(c.id)}
												alt=""
												className="h-full w-full object-cover"
											/>
											{/* Default tile frame: the game bakes a 1px white
											    border into each icon; the higher-res icons
											    don't have one, so it is drawn here. */}
											<span className="pointer-events-none absolute inset-0 border border-white" />
											{active && (
												<span
													className="uni2-cursor-pulse-border pointer-events-none absolute inset-0 z-10 border-2 sm:border-[0.2cqw]"
													style={{ borderColor: CURSOR_RED }}
												/>
											)}
											{active && (
												/* Red corner wedge behind the label: a right triangle
												   with a 45-degree hypotenuse, part of the frame. */
												<span
													className="uni2-cursor-pulse-fill pointer-events-none absolute left-0 top-0 z-10 h-[24px] w-[24px] sm:h-[1.9cqw] sm:w-[1.9cqw]"
													style={{
														background: CURSOR_RED,
														clipPath: "polygon(0 0, 100% 0, 0 100%)",
													}}
												/>
											)}
											{active && (
												<span
													className="pointer-events-none absolute left-[1px] top-[1px] z-20 text-[14px] font-black leading-none text-white sm:left-[0.1cqw] sm:top-[0.1cqw] sm:text-[clamp(11px,1.5cqw,19px)]"
													style={{ textShadow: CURSOR_LABEL_SHADOW }}
												>
													1P
												</span>
											)}
										</a>
									);
								})}
							</div>
						</div>
					</div>
				</section>
			</Uni2Main>
		</div>
	);
}
