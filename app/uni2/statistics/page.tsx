import type { Metadata } from "next";
import { Uni2Statistics } from "#src/uni2/react/pages/statisticsPage/distribution";

export const metadata: Metadata = {
	title: "UNI2 Stats - Statistics",
};

export default function StatisticsPage() {
	return <Uni2Statistics />;
}
