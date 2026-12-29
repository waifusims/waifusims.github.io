"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { PlayerProfilePage } from "#src/uni2/react/pages/playerProfilePage/PlayerProfilePage";

function Player() {
	const searchParams = useSearchParams();
	const playerId = searchParams.get("id");
	return <PlayerProfilePage playerId={playerId} />;
}

export default function PlayerPage() {
	return (
		<>
			<Suspense>
				<Player />
			</Suspense>
			<title>UNI2 Stats - Player Profile</title>
		</>
	);
}
