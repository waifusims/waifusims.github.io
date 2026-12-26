import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function nextConfig(phase: string): NextConfig {
	return {
		images: {
			unoptimized: true,
		},
		...(phase === PHASE_DEVELOPMENT_SERVER
			? {
					rewrites: () =>
						Promise.resolve([
							{ source: "/", destination: "/index.html" },
							{ source: "/eov/skillsim", destination: "/eov/skillsim.html" },
						]),
				}
			: { output: "export" }),
	};
}
