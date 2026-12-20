"use client";

import {
	QueryClient,
	QueryClientProvider,
	useQuery,
} from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import type { IrData } from "#react/uni2/data";

// Transport and cache live here only. Today the source is the JSON published
// by the data pipeline; moving to an API means changing fetchIrData.

export interface IrDataPayload extends IrData {
	active_histogram?: IrData["histogram"];
}

const DATA_BASE =
	process.env.NEXT_PUBLIC_DATA_BASE ??
	"https://raw.githubusercontent.com/waifusims/uni2-data/data-latest";

async function fetchJson<T>(path: string, signal?: AbortSignal): Promise<T> {
	// GitHub's raw CDN cannot be configured, so callers pass a unique
	// query when they need a cache miss; the browser cache is bypassed too.
	const res = await fetch(`${DATA_BASE}/${path}`, { signal, cache: "no-store" });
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

export const queryKeys = {
	irData: ["uni2", "irData"] as const,
};

export async function fetchIrData(
	signal?: AbortSignal,
): Promise<IrDataPayload> {
	// The version pointer is fetched with a unique query (the CDN keys on the
	// full URL), then the dataset is requested under that version.
	let version: number | undefined;
	try {
		const ptr = await fetchJson<{ version: number }>(
			`data_version.json?t=${Date.now()}`,
			signal,
		);
		version = ptr.version;
	} catch {
		version = undefined;
	}
	return fetchJson<IrDataPayload>(
		version
			? `ir_data.json.gz?v=${version}`
			: `ir_data.json.gz?t=${Date.now()}`,
		signal,
	);
}

// The whole dataset, cached once. Every surface hook below reads this so the
// UI code stays expressive while only one request is made.
export function useDataset() {
	return useQuery({
		queryKey: queryKeys.irData,
		queryFn: ({ signal }) => fetchIrData(signal),
		// No bundled fallback: the dataset comes from the published source,
		// fetched in the browser only (the static export renders the skeleton).
		enabled: typeof window !== "undefined",
	});
}

export function QueryProvider({ children }: { children: ReactNode }) {
	const [client] = useState(
		() =>
			new QueryClient({
				defaultOptions: {
					queries: { retry: 1, refetchOnWindowFocus: false },
				},
			}),
	);
	return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
