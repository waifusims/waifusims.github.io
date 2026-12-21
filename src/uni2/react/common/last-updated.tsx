"use client";

import { InfoIcon } from "#src/common/react/InfoIcon";
import { useEffect, useState } from "react";

// Absolute timestamp — what the tooltip shows on hover.
function formatWhen(epoch: number): string {
	return new Date(epoch * 1000).toLocaleString(undefined, {
		year: "numeric",
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
}

// Relative label ("3 hours ago") against an explicit clock — derived during
// render, never swapped in by an effect.
function formatRelative(epoch: number, now: number): string {
	const s = Math.max(0, Math.floor(now / 1000 - epoch));
	const units: [number, string][] = [
		[31536000, "year"],
		[2592000, "month"],
		[604800, "week"],
		[86400, "day"],
		[3600, "hour"],
		[60, "minute"],
	];
	for (const [secs, name] of units) {
		if (s >= secs) {
			const v = Math.floor(s / secs);
			return `${v} ${name}${v > 1 ? "s" : ""} ago`;
		}
	}
	return "just now";
}

// "Last updated: 3 hours ago" — hover for the exact timestamp. The label is
// derived during render from a once-a-minute clock (no setState in effects).
export function LastUpdated({ epoch }: { epoch: number }) {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const id = setInterval(() => setNow(Date.now()), 60_000);
		return () => clearInterval(id);
	}, []);
	return (
		<span className="inline-flex items-center gap-1 tabular-nums">
			Last updated: {formatRelative(epoch, now)}
			<InfoIcon content={formatWhen(epoch)} label="Exact last-updated time" />
		</span>
	);
}
