import type { Metadata } from "next";
import { CharacterSelectPage } from "#src/uni2/react/pages/characterPage/CharacterSelectPage";

export const metadata: Metadata = {
	title: "UNI2 Stats - Characters",
};

export default function CharactersPage() {
	return <CharacterSelectPage />;
}
