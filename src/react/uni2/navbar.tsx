"use client";

// UNI2 site navbar: the two top-level pages, switchable from anywhere.
// Plain links (each page is a virtual document booted from the same static
// export); the active entry follows the route the page was opened on.
const ITEMS = [
	{ key: "leaderboards", href: "/uni2/leaderboards", label: "Leaderboards" },
	{ key: "statistics", href: "/uni2/statistics", label: "Statistics" },
] as const;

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
				className="mr-3 shrink-0 px-1 text-xl font-bold tracking-tight text-white hover:text-white/80"
			>
				<span className="text-uni-accent">U</span>NI2{" "}
				<span className="text-uni-accent">S</span>tats
			</a>
			{items.map((item) => {
				const isActive = item.key === active;
				return (
					<a
						key={item.key}
						href={item.href}
						aria-current={isActive ? "page" : undefined}
						className={`border-b-2 px-4 py-2.5 text-[15px] font-medium transition-colors ${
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
