import type { CSSProperties, ReactNode } from "react";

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

export enum SkeletonBlockRadius {
	None = "none",
	Small = "sm",
	Medium = "md",
	Full = "full",
}

export enum SkeletonBlockRoundness {
	None = "",
	Small = "rounded-sm",
	Medium = "rounded-md",
	Full = "rounded-full",
}

export interface SkeletonBlockProps {
	className?: string;
	// sm = text/table bars, none = avatars/icons, md = inputs/buttons,
	// full = pills and switch tracks.
	radius?: SkeletonBlockRadius;
	style?: CSSProperties;
}

const SKELETON_BLOCK_ROUNDNESS_BY_RADIUS: Record<SkeletonBlockRadius, SkeletonBlockRoundness> = {
	[SkeletonBlockRadius.None]: SkeletonBlockRoundness.None,
	[SkeletonBlockRadius.Small]: SkeletonBlockRoundness.Small,
	[SkeletonBlockRadius.Medium]: SkeletonBlockRoundness.Medium,
	[SkeletonBlockRadius.Full]: SkeletonBlockRoundness.Full,
}

export function SkeletonBlock({ className = "", radius = SkeletonBlockRadius.Small, style }: SkeletonBlockProps) {
	const roundness = SKELETON_BLOCK_ROUNDNESS_BY_RADIUS[radius];

	return (
		<span
			className={`block ${roundness} bg-white/10 ${className}`.trim()}
			style={style}
		/>
	);
}
