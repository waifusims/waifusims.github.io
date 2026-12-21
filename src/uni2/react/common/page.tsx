import type { ReactNode } from "react";

// Shared page container for every UNI2 page: one place for the max width and
// the outer padding, so header/content never shifts between views.
export function Uni2Main({ children }: { children: ReactNode }) {
	return (
		<main className="mx-auto max-w-[1440px] px-4 pb-8 pt-4">{children}</main>
	);
}
