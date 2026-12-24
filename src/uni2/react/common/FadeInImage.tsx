import type { ImgHTMLAttributes } from "react";

// An <img> that fades in on mount via the `uni2-image-in` animation. Because
// the select art is keyed by character, every switch remounts it and replays
// the fade - no load-state bookkeeping needed.
export function FadeInImage({
	className,
	...rest
}: ImgHTMLAttributes<HTMLImageElement>) {
	return <img {...rest} className={`uni2-image-in ${className ?? ""}`} />;
}
