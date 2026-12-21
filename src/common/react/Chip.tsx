import type { ReactNode } from "react";

export function Chip({
	active,
	onClick,
	icon,
	children,
}: {
	active: boolean;
	onClick: () => void;
	icon?: ReactNode;
	children: ReactNode;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			className={`flex h-9 items-center gap-1.5 rounded-full border text-[15px] font-medium transition-colors ${
				icon ? "pl-1 pr-3.5" : "px-3.5"
			} ${
				active
					? "border-uni-accent bg-uni-accent text-white hover:bg-uni-accent-bright"
					: "border-white/20 text-white hover:bg-white/10 hover:text-white"
			}`}
		>
			{icon}
			{children}
		</button>
	);
}
