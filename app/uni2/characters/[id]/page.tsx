import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
	ALL_CHARACTER_IDS,
	CharacterId,
	getName,
} from "#src/uni2/domain/models/character";
import { CharacterPage } from "#src/uni2/react/pages/characterPage/CharacterPage";

export const dynamicParams = false;

export function generateStaticParams() {
	return ALL_CHARACTER_IDS.map((id) => ({ id }));
}

function canonicalCharacterId(id: string): CharacterId | undefined {
	return ALL_CHARACTER_IDS.find((candidate) => String(candidate) === id);
}

export async function generateMetadata({
	params,
}: {
	params: Promise<{ id: string }>;
}): Promise<Metadata> {
	const { id } = await params;
	const characterId = canonicalCharacterId(id);
	const name = characterId ? getName(characterId) : undefined;
	return { title: name ? `UNI2 Stats - ${name}` : "UNI2 Stats" };
}

export default async function CharacterDetailPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	const characterId = canonicalCharacterId(id);
	if (!characterId) notFound();
	return <CharacterPage characterId={characterId} />;
}
