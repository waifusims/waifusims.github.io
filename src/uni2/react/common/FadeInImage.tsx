import type { ImgHTMLAttributes } from "react";

export function FadeInImage({
	className,
	...rest
}: ImgHTMLAttributes<HTMLImageElement>) {
	return <img {...rest} className={`uni2-image-in ${className ?? ""}`} />;
}
