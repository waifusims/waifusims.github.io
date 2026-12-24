"use client";

// UNI2 site navbar: the two top-level pages, switchable from anywhere.
// Plain links (each page is a virtual document booted from the same static
// export); the active entry follows the route the page was opened on.
const ITEMS = [
	{ key: "leaderboards", href: "/uni2/rankings", label: "Rankings" },
	{ key: "characters", href: "/uni2/characters", label: "Characters" },
	{ key: "statistics", href: "/uni2/statistics", label: "Statistics" },
] as const;

// The match-start splash monologue, kept verbatim but pre-wrapped into
// balanced lines so every breakpoint shows the same block.
const SPLASH_LINES = [
	"There must be some reason why you",
	"are standing here. Is it because",
	"you have some unyielding wish? Or",
	"do you just want to perpetrate",
	"violence? Whatever the case, you must",
	"eliminate the obstacles in your way.",
];
const SPLASH_TEXT = SPLASH_LINES.join(" ");

export function Uni2Navbar({
	active,
	playerHref,
	characterHref,
	characterLabel,
}: {
	active: (typeof ITEMS)[number]["key"] | "player" | "character";
	playerHref?: string;
	characterHref?: string;
	characterLabel?: string;
}) {
	// The player and character tabs only exist on their own pages; everywhere
	// else the nav is just the top-level entries.
	const items = [
		...ITEMS,
		...(active === "player" && playerHref
			? [{ key: "player" as const, href: playerHref, label: "Player Profile" }]
			: []),
		...(characterHref
			? [
					{
						key: "character" as const,
						href: characterHref,
						label: characterLabel ?? "Character",
					},
				]
			: []),
	];
	return (
		// Full-bleed bar: the content row spans the viewport too, not the
		// page's centered max-width column.
		<nav className="mb-4 border-b border-white/15">
			<div className="flex items-stretch gap-1 overflow-x-auto overflow-y-hidden px-4">
				<a
					href="/uni2"
					title={SPLASH_TEXT}
					className="group relative flex h-10 shrink-0 items-center px-2 sm:h-14 sm:px-3"
				>
					{/* The splash monologue sits behind just the wordmark, kept as
					    quiet (and as small) as it is in game. Font and box scale
					    together at sm, so the line breaks stay identical. */}
					<span
						aria-hidden="true"
						className="pointer-events-none absolute inset-0 flex select-none flex-col justify-center text-[5px] leading-[1.1] text-white/15 [-webkit-text-size-adjust:100%] [text-size-adjust:100%] sm:text-[8px]"
					>
						{SPLASH_LINES.map((line) => (
							<span
								key={line}
								className="block whitespace-nowrap text-justify [text-align-last:justify]"
							>
								{line}
							</span>
						))}
					</span>
					<span className="relative z-10 text-lg font-bold tracking-tight text-white sm:text-3xl">
						<span className="text-uni-accent">U</span>NI2{" "}
						<span className="text-uni-accent">S</span>tats
					</span>
				</a>
				{items.map((item) => {
					const isActive = item.key === active;
					return (
						<a
							key={item.key}
							href={item.href}
							aria-current={isActive ? "page" : undefined}
							// -mb-px lets the active underline sit on top of the
							// navbar's own bottom border instead of above it.
							className={`-mb-px flex items-center border-b-2 px-2 py-2 text-sm font-medium transition-colors text-nowrap sm:px-4 sm:py-2.5 sm:text-[15px] ${
								isActive
									? "border-uni-accent text-white"
									: "border-transparent text-white/60 hover:text-white"
							}`}
						>
							{item.label}
						</a>
					);
				})}
			</div>
		</nav>
	);
}
