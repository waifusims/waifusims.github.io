"use client"

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Uni2IrLeaderboard } from "#src/uni2/react/pages/leaderboardsPage/leaderboard";
import { PlayerProfilePage } from "#src/uni2/react/pages/playerProfilePage/PlayerProfilePage";
import { CharacterPage } from "#src/uni2/react/pages/characterPage/CharacterPage";
import { CharacterSelectPage } from "#src/uni2/react/pages/characterPage/CharacterSelectPage";
import { Uni2Statistics } from "#src/uni2/react/pages/statisticsPage/distribution";
import { characterIdFrom, type CharacterId } from "#src/uni2/domain/models/character";
import { Uni2Navbar } from "#src/uni2/react/common/navbar";
import { Uni2Main } from "#src/uni2/react/common/page";
import {
	slugToView,
	type BoardView,
} from "#src/uni2/domain/utils/slugs";

const CASE_INSENSITIVE_ROUTES = new Set([
	"/eov/skillsim.html",
]);

// Virtual pages: every ungenerated path boots from this one shared document
// (the static host has no rewrites). The route is read straight off the URL
// during render — no state + effect round-trip, so the first render already
// returns the right view and nothing ever swaps.
const PLAYER_PATH = /^\/uni2\/player\/([^/]+)\/?$/;
const CHARACTER_PATH = /^\/uni2\/characters\/([^/]+)\/?$/;
const CHARACTERS_PATH = /^\/uni2\/characters\/?$/;
const BOARD_PATH = /^\/uni2\/rankings\/([^/]+)\/?$/;
const RANKINGS_PATH = /^\/uni2\/rankings\/?$/;
const STATS_PATH = /^\/uni2\/statistics\/?$/;

type Route =
	| { kind: "player"; id: string }
	| { kind: "player-missing" }
	| { kind: "character"; id: CharacterId }
	| { kind: "characters" }
	| { kind: "board"; leaderboardId: BoardView | null }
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

	// Character pages: /uni2/characters/<id>/ or /uni2/character?id=...
	const character = path.match(CHARACTER_PATH);
	if (character) {
		const id = characterIdFrom(decodeURIComponent(character[1]));
		if (id !== undefined) return { kind: "character", id };
	}
	if (/^\/uni2\/character\/?$/.test(path)) {
		const id = characterIdFrom(new URLSearchParams(search).get("id"));
		if (id !== undefined) return { kind: "character", id };
	}
	if (CHARACTERS_PATH.test(path)) return { kind: "characters" };

	if (STATS_PATH.test(path)) return { kind: "stats" };

	const board = path.match(BOARD_PATH);
	const boardView = board ? slugToView(board[1]) : null;
	if (boardView !== null) {
		return { kind: "board", leaderboardId: boardView };
	}

	// /uni2/player with no id at all: explicit message, not a host 404.
	if (/^\/uni2\/player\/?$/.test(path)) return { kind: "player-missing" };

	// /uni2 and /uni2/rankings land on a board; ?board= picks it and the
	// default applies when it is absent or unknown.
	if (path === "/uni2" || path === "/uni2/") {
		return { kind: "board", leaderboardId: null };
	}

	if (RANKINGS_PATH.test(path)) {
		const board = new URLSearchParams(search).get("board");
		return {
			kind: "board",
			leaderboardId: board === null ? null : slugToView(board),
		};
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
			// Navigating to the view already shown is a no-op: pushing it
			// would duplicate the current history entry (back goes nowhere).
			const viewOf = (url: URL): string => {
				let p = url.pathname.replace(/\/+$/, "") || "/";
				// Bare /uni2 canonicalizes onto the rankings entry point.
				if (p === "/uni2") p = "/uni2/rankings";
				return `${p}${url.search}${url.hash}`;
			};
			const dest = new URL(href, window.location.href);
			if (viewOf(dest) === viewOf(new URL(window.location.href))) return;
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
		// Bare /uni2 collapses onto the rankings entry point.
		if (p === "/uni2" || p === "/uni2/") {
			window.history.replaceState(null, "", "/uni2/rankings");
			return;
		}
		const full = window.location.pathname + window.location.search;
		if (route?.kind === "player") {
			const want = `/uni2/player?id=${encodeURIComponent(route.id)}`;
			if (full !== want) window.history.replaceState(null, "", want);
		}
		if (route?.kind === "character") {
			const want = `/uni2/characters/${route.id}`;
			if (full !== want) window.history.replaceState(null, "", want);
		}
		// Default titles for the virtual pages (profile and character pages
		// override with the player/character name).
		if (route?.kind === "stats") document.title = "UNI2 Stats - Statistics";
		else if (route?.kind === "board") document.title = "UNI2 Stats - Rankings";
	}, [route, router]);

	if (path && CASE_INSENSITIVE_ROUTES.has(path.toLowerCase())) {
		return null; // redirect happens in the effect above
	}

	if (route?.kind === "player") {
		return <PlayerProfilePage playerId={route.id} />;
	}
	if (route?.kind === "character") {
		return <CharacterPage characterId={route.id} />;
	}
	if (route?.kind === "characters") {
		return <CharacterSelectPage />;
	}
	if (route?.kind === "board") {
		// Key on the board: the page owns its selected view as state, so
		// navigating to another board must mount a fresh instance (otherwise
		// the URL changes but the displayed board keeps the old state).
		return (
			<Uni2IrLeaderboard
				key={route.leaderboardId ?? "overall"}
				leaderboardId={route.leaderboardId}
			/>
		);
	}
	if (route?.kind === "stats") {
		return <Uni2Statistics />;
	}
	if (route?.kind === "player-missing") {
		return (
			<div className="uni2-root">
				<Uni2Navbar active="player" playerHref="/uni2/player" />
				<Uni2Main>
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
					<Uni2Navbar active="leaderboards" />
					<main className="mx-auto max-w-[1440px] px-4 py-8">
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
