import type { CSSProperties, ReactNode } from "react";

// Loading placeholders across the UNI2 pages share one visual language: the
// whole skeleton pulses as a unit (never per block) and every block is the
// same white wash. Bars round their corners; avatars, character icons and
// cover images stay square because their real counterparts are square images.

export function Skeleton({
	children,
	className = "",
}: {
	children: ReactNode;
	className?: string;
}) {
	return (
		<div aria-hidden="true" className={`animate-pulse ${className}`}>
			{children}
		</div>
	);
}

export function SkeletonBlock({
	className = "",
	radius = "sm",
	style,
}: {
	className?: string;
	// sm = text/table bars, none = avatars/icons, md = inputs/buttons,
	// full = pills and switch tracks.
	radius?: "none" | "sm" | "md" | "full";
	style?: CSSProperties;
}) {
	const rounded = {
		none: "",
		sm: "rounded-sm",
		md: "rounded-md",
		full: "rounded-full",
	}[radius];
	return (
		<span
			className={`block ${rounded} bg-white/10 ${className}`.trim()}
			style={style}
		/>
	);
}
