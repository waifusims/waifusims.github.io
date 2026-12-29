"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
	Uni2IrLeaderboard,
	queryValueToLeaderboardId,
} from "#src/uni2/react/pages/leaderboardsPage/leaderboard";

function Rankings() {
	const searchParams = useSearchParams();
	const urlLeaderboardId = searchParams.get("board");
	const targetLeaderboardId =
		urlLeaderboardId === null
			? null
			: queryValueToLeaderboardId(urlLeaderboardId);
	return <Uni2IrLeaderboard leaderboardId={targetLeaderboardId} />;
}

export default function RankingsPage() {
	return (
		<>
			<Suspense>
				<Rankings />
			</Suspense>
			<title>UNI2 Stats - Rankings</title>
		</>
	);
}
