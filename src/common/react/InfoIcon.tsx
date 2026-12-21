import { ReactNode } from "react";
import { Tooltip } from "#src/common/react/Tooltip";

export function InfoIcon({
	content,
	label,
	align,
	side,
}: {
	content: ReactNode;
	label: string;
	align?: "center" | "right";
	side?: "top" | "bottom";
}) {
	return (
		<Tooltip content={content} align={align} side={side} pinnable>
			<button
				type="button"
				aria-label={label}
				className="inline-flex translate-y-[1px] cursor-pointer items-center text-white/40 transition-colors hover:text-white"
			>
				<svg
					viewBox="0 0 16 16"
					className="block h-4 w-4"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.6"
					aria-hidden="true"
				>
					<circle cx="8" cy="8" r="6.5" />
					<path d="M8 7.4v3.8" />
					<circle cx="8" cy="4.8" r="1" fill="currentColor" stroke="none" />
				</svg>
			</button>
		</Tooltip>
	);
}