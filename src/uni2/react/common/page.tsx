import type { ReactNode } from "react";

export function Uni2Main({ children }: { children: ReactNode }) {
	return (
		<main className="mx-auto max-w-[1440px] px-4 pb-8 pt-2">{children}</main>
	);
}
