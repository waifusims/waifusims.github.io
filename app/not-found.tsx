"use client"

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Uni2IrLeaderboard } from "#react/uni2/leaderboard";
import { Uni2PlayerProfile } from "#react/uni2/profile";
import { Uni2Statistics } from "#react/uni2/distribution";
import { Uni2Navbar } from "#react/uni2/navbar";
import { Uni2Main } from "#react/uni2/page";
import { legacyQueryToSlug, slugToView } from "#react/uni2/slugs";

const CASE_INSENSITIVE_ROUTES = new Set([
	"/eov/skillsim.html",
]);

// Virtual pages: every ungenerated path boots from this one shared document
// (the static host has no rewrites). The route is read straight off the URL
// during render — no state + effect round-trip, so the first render already
// returns the right view and nothing ever swaps.
const PLAYER_PATH = /^\/uni2\/player\/([^/]+)\/?$/;
const BOARD_PATH = /^\/uni2\/leaderboards\/([^/]+)\/?$/;
const STATS_PATH = /^\/uni2\/statistics\/?$/;
const LEGACY_BOARD_PATH = /^\/uni2\/ir\/?$/;
const LEGACY_PROFILE_PATH = /^\/uni2\/ir\/profile\/?$/;
const LEGACY_LEADERBOARDS_PATH = /^\/uni2\/leaderboards\/?$/;

type Route =
	| { kind: "player"; id: string }
	| { kind: "player-missing" }
	| { kind: "board"; slug: string }
	| { kind: "stats" }
	| { kind: "none" };

function resolveRoute(path: string, search: string): Route {
	const player = path.match(PLAYER_PATH);
	if (player) return { kind: "player", id: decodeURIComponent(player[1]) };
	// Query-param form of the same views: /uni2/player?id=...
	if (/^\/uni2\/player\/?$/.test(path)) {
		const q = new URLSearchParams(search);
		const id = q.get("id") ?? q.get("steamid");
		if (id) return { kind: "player", id };
	}

	if (STATS_PATH.test(path)) return { kind: "stats" };

	const board = path.match(BOARD_PATH);
	if (board && slugToView(board[1]) !== null) {
		return { kind: "board", slug: board[1] };
	}

	// /uni2/player with no id at all: explicit message, not a host 404.
	if (/^\/uni2\/player\/?$/.test(path)) return { kind: "player-missing" };

	// Legacy entry points resolve onto the same views.
	// /uni2 and /uni2/leaderboards land on a board; ?board= picks it and the
	// default applies when it is absent or unknown.
	if (path === "/uni2" || path === "/uni2/") {
		return { kind: "board", slug: "overall" };
	}
	if (LEGACY_LEADERBOARDS_PATH.test(path)) {
		const slug = new URLSearchParams(search).get("board");
		return {
			kind: "board",
			slug: slug && slugToView(slug) !== null ? slug : "overall",
		};
	}
	if (LEGACY_BOARD_PATH.test(path)) {
		return {
			kind: "board",
			slug: legacyQueryToSlug(new URLSearchParams(search).get("board")),
		};
	}
	if (LEGACY_PROFILE_PATH.test(path)) {
		const p = new URLSearchParams(search);
		const raw = p.get("id") ?? p.get("steamid");
		return raw
			? { kind: "player", id: raw }
			: { kind: "board", slug: "overall" };
	}
	return { kind: "none" };
}

export default function NotFoundPage() {
	const router = useRouter();

	// Client-side document: derive the route from the URL during render.
	// The exported server pass has no URL and renders nothing.
	const path = typeof window === "undefined" ? null : window.location.pathname;
	const route = path ? resolveRoute(path, window.location.search) : null;

	// In-app navigation without a document reload: intercept same-origin
	// link clicks, push the path, and re-render from the URL. Works in dev
	// and in the static export alike, so swapping views never flashes.
	const [, setNavTick] = useState(0);
	useEffect(() => {
		function rerender(): void {
			setNavTick((n) => n + 1);
		}
		function onClick(e: MouseEvent): void {
			if (
				e.defaultPrevented ||
				e.button !== 0 ||
				e.metaKey ||
				e.ctrlKey ||
				e.shiftKey ||
				e.altKey
			)
				return;
			const a = (e.target as Element | null)?.closest?.("a");
			if (!a) return;
			const href = a.getAttribute("href") ?? "";
			if (!href.startsWith("/") || (a.target && a.target !== "_self")) return;
			e.preventDefault();
			window.history.pushState(null, "", href);
			// A new view starts at the top; without this the old scroll
			// position carries across the client-side navigation.
			window.scrollTo(0, 0);
			rerender();
		}
		window.addEventListener("popstate", rerender);
		document.addEventListener("click", onClick);
		return () => {
			window.removeEventListener("popstate", rerender);
			document.removeEventListener("click", onClick);
		};
	}, []);

	// URL-bar hygiene only (never content): case-insensitive legacy routes
	// redirect, and legacy query links collapse onto their canonical path.
	// Hooks run unconditionally — above every early return.
	useEffect(() => {
		const p = window.location.pathname;
		const lower = p.toLowerCase();
		if (CASE_INSENSITIVE_ROUTES.has(lower)) {
			void router.replace(lower);
			return;
		}
		// Bare /uni2 collapses onto the leaderboards entry point.
		if (p === "/uni2" || p === "/uni2/") {
			window.history.replaceState(null, "", "/uni2/leaderboards");
			return;
		}
		const full = window.location.pathname + window.location.search;
		if (route?.kind === "board") {
			const want = `/uni2/leaderboards?board=${encodeURIComponent(route.slug)}`;
			if (full !== want) window.history.replaceState(null, "", want);
		} else if (route?.kind === "player") {
			const want = `/uni2/player?id=${encodeURIComponent(route.id)}`;
			if (full !== want) window.history.replaceState(null, "", want);
		}
		// Default titles for the virtual pages (profile overrides with its name).
		if (route?.kind === "stats") document.title = "UNI2 Stats - Statistics";
		else if (route?.kind === "board") document.title = "UNI2 Stats - Leaderboards";
	}, [route, router]);

	if (path && CASE_INSENSITIVE_ROUTES.has(path.toLowerCase())) {
		return null; // redirect happens in the effect above
	}

	if (route?.kind === "player") {
		return <Uni2PlayerProfile playerId={route.id} />;
	}
	if (route?.kind === "board") {
		return <Uni2IrLeaderboard slug={route.slug} />;
	}
	if (route?.kind === "stats") {
		return <Uni2Statistics />;
	}
	if (route?.kind === "player-missing") {
		return (
			<div className="uni2-root">
				<Uni2Main>
					<Uni2Navbar active="player" playerHref="/uni2/player" />
					<h1 className="text-2xl font-semibold text-white">Error</h1>
					<p className="mt-2 text-base text-white">
						No player ID provided in URL.
					</p>
				</Uni2Main>
			</div>
		);
	}
	if (route) {
		// UNI2 paths keep the app chrome so a bad id still leaves working
		// navigation; anything else gets the plain host 404.
		if (path?.startsWith("/uni2")) {
			return (
				<div className="uni2-root">
					<main className="mx-auto max-w-[1440px] px-4 py-8">
						<Uni2Navbar active="leaderboards" />
						<h1 className="text-2xl font-semibold text-white">
							404 - Page Not Found
						</h1>
						<p className="mt-2 text-white/60">
							That page does not exist. Use the navigation above to get back.
						</p>
					</main>
				</div>
			);
		}
		return <h1>404 - Page Not Found</h1>;
	}
	// Server pass: paint the dark UNI2 canvas immediately so the host's
	// default (EOV-green) body never flashes through before hydration.
	return <div className="uni2-root" aria-hidden="true" />;
}
