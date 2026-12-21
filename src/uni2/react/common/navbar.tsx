"use client";

// UNI2 site navbar: the two top-level pages, switchable from anywhere.
// Plain links (each page is a virtual document booted from the same static
// export); the active entry follows the route the page was opened on.
const ITEMS = [
	{ key: "leaderboards", href: "/uni2/leaderboards", label: "Leaderboards" },
	{ key: "statistics", href: "/uni2/statistics", label: "Statistics" },
] as const;

// The match-start splash monologue, kept verbatim.
const SPLASH_TEXT =
	"There must be some reason why you are standing here. Is it because you have some unyielding wish? Or do you just want to perpetrate violence? Whatever the case, you must eliminate the obstacles in your way.";

export function Uni2Navbar({
	active,
	playerHref,
}: {
	active: (typeof ITEMS)[number]["key"] | "player";
	playerHref?: string;
}) {
	// The player tab only exists on player pages; everywhere else the nav is
	// just the two top-level entries.
	const items = [
		...ITEMS,
		...(active === "player" && playerHref
			? [{ key: "player" as const, href: playerHref, label: "Player Profile" }]
			: []),
	];
	return (
		<nav className="mb-6 flex items-center gap-1 overflow-x-auto border-b border-white/15">
			<a
				href="/uni2"
				title={SPLASH_TEXT}
				className="group relative mr-3 flex h-11 shrink-0 items-center px-1 sm:h-16"
			>
				{/* The splash monologue sits behind just the wordmark, kept as
				    quiet (and as small) as it is in game. The logo box grows on
				    wide screens so the whole line fits behind it. */}
				<span
					aria-hidden="true"
					className="pointer-events-none absolute inset-0 flex select-none items-center text-justify text-[5px] leading-[1.15] text-white/20 [text-align-last:justify] sm:text-[8px]"
				>
					{SPLASH_TEXT}
				</span>
				<span className="relative z-10 text-lg font-bold tracking-tight text-white sm:text-4xl">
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
						className={`border-b-2 px-4 py-2.5 text-[15px] font-medium transition-colors text-nowrap ${
							isActive
								? "border-uni-accent text-white"
								: "border-transparent text-white/60 hover:text-white"
						}`}
					>
						{item.label}
					</a>
				);
			})}
		</nav>
	);
}
