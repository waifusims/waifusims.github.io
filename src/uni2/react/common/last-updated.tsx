"use client";

import { InfoIcon } from "#src/common/react/InfoIcon";
import { useEffect, useState } from "react";

function formatWhen(epoch: number): string {
	return new Date(epoch * 1000).toLocaleString(undefined, {
		year: "numeric",
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
}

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
