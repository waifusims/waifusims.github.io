"use client";

import { useSyncExternalStore } from "react";
import { Uni2Navbar } from "#src/uni2/react/common/navbar";
import { Uni2Main } from "#src/uni2/react/common/page";

const NOOP_SUBSCRIBE = () => () => {};

function usePathname(): string | null {
	return useSyncExternalStore(
		NOOP_SUBSCRIBE,
		() => window.location.pathname,
		() => null,
	);
}

export default function NotFoundPage() {
	const pathname = usePathname();
	const isUni2 =
		pathname !== null &&
		(pathname === "/uni2" || pathname.startsWith("/uni2/"));

	return (
		<>
			<title>404 - Page Not Found</title>
			{isUni2 ? (
				<div className="uni2-root">
					<Uni2Navbar active="leaderboards" />
					<Uni2Main>
						<h1 className="text-2xl font-semibold text-white">
							404 - Page Not Found
						</h1>
					</Uni2Main>
				</div>
			) : (
				<div className="not-found-generic">
					<h1>404 - Page Not Found</h1>
				</div>
			)}
		</>
	);
}
