"use client";

import {
	QueryClient,
	QueryClientProvider,
	useQuery,
} from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import type {
	AggregatesData,
	LeaderboardsData,
	ProfilesData,
} from "#src/uni2/domain/models/data";
import {
	type RawAggregatesData,
	type RawLeaderboardsData,
	type RawProfilesData,
	translateAggregates,
	translateLeaderboards,
	translateProfiles,
} from "#src/uni2/react/queries/datasets";

// Transport and cache live here only. The source is the JSON published by the
// data pipeline; moving to an API means changing fetchDataset.

const DATA_BASE =
	process.env.NEXT_PUBLIC_DATA_BASE ??
	"https://raw.githubusercontent.com/waifusims/uni2-data/data-latest";

async function fetchJson<T>(
	path: string,
	signal?: AbortSignal,
	noStore = false,
): Promise<T> {
	// Only the tiny version pointer needs a guaranteed cache miss (it gets a
	// unique query + no-store). The big datasets are requested under
	// ?v=<version>, so letting the HTTP cache keep them is what makes the
	// per-minute version check cheap.
	const res = await fetch(`${DATA_BASE}/${path}`, {
		signal,
		...(noStore ? { cache: "no-store" as RequestCache } : {}),
	});
	if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
	const bytes = new Uint8Array(await res.arrayBuffer());
	if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
		const stream = new Blob([bytes])
			.stream()
			.pipeThrough(new DecompressionStream("gzip"));
		return (await new Response(stream).json()) as T;
	}
	return JSON.parse(new TextDecoder().decode(bytes)) as T;
}

// The version pointer is fetched with a unique query (the CDN keys on the
// full URL), then the dataset is requested under that version. Every file
// shares the same pointer, so one publish invalidates all three.
async function fetchDataset<T>(
	name: string,
	signal?: AbortSignal,
): Promise<T> {
	let version: number | undefined;
	try {
		const ptr = await fetchJson<{ version: number }>(
			`data_version.json?t=${Date.now()}`,
			signal,
			true,
		);
		version = ptr.version;
	} catch {
		version = undefined;
	}
	return fetchJson<T>(
		version
			? `${name}.json.gz?v=${version}`
			: `${name}.json.gz?t=${Date.now()}`,
		signal,
	);
}

export const queryKeys = {
	leaderboards: ["uni2", "leaderboards"] as const,
	profiles: ["uni2", "profiles"] as const,
	aggregates: ["uni2", "aggregates"] as const,
};

// The published files still expose game ids; translation to the CharacterId
// domain model happens here, once, as the data enters the app.
export async function fetchLeaderboards(
	signal?: AbortSignal,
): Promise<LeaderboardsData> {
	return translateLeaderboards(
		await fetchDataset<RawLeaderboardsData>("leaderboards", signal),
	);
}

export async function fetchProfiles(
	signal?: AbortSignal,
): Promise<ProfilesData> {
	return translateProfiles(
		await fetchDataset<RawProfilesData>("profiles", signal),
	);
}

export async function fetchAggregates(
	signal?: AbortSignal,
): Promise<AggregatesData> {
	return translateAggregates(
		await fetchDataset<RawAggregatesData>("aggregates", signal),
	);
}

// One query per published file; hooks below subscribe to the files they
// actually need, so a boards-only publish does not refetch profiles.
function useDataset<T>(
	queryKey: readonly unknown[],
	fetcher: (signal?: AbortSignal) => Promise<T>,
	enabled = true,
) {
	return useQuery({
		queryKey,
		queryFn: ({ signal }) => fetcher(signal),
		// No bundled fallback: the datasets come from the published source,
		// fetched in the browser only (the static export renders the skeleton).
		enabled: enabled && typeof window !== "undefined",
	});
}

export function useLeaderboards() {
	return useDataset(queryKeys.leaderboards, fetchLeaderboards);
}

export function useProfiles(enabled = true) {
	return useDataset(queryKeys.profiles, fetchProfiles, enabled);
}

export function useAggregates() {
	return useDataset(queryKeys.aggregates, fetchAggregates);
}

export function QueryProvider({ children }: { children: ReactNode }) {
	const [client] = useState(
		() =>
			new QueryClient({
				defaultOptions: {
					queries: {
						retry: 1,
						refetchOnWindowFocus: false,
						staleTime: 5 * 60_000,
						// Keep long-lived pages in step with new publishes.
						refetchInterval: 60_000,
					},
				},
			}),
	);
	return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
