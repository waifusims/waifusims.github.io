"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function Uni2IndexPage() {
	const router = useRouter();
	useEffect(() => {
		router.replace("/uni2/rankings");
	}, [router]);
	return <div className="uni2-root" />;
}
