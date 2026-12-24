import {
	iconPath,
	type CharacterId,
} from "#src/uni2/domain/models/character";

// Character portrait from public/uni2/characters/icons/{Name}.png. Pass a
// CharacterId; the component resolves the file itself, so consumers never
// deal with paths and it works the same wherever it is rendered. An unknown
// or missing id renders a neutral placeholder.
export interface CharacterIconProps {
	characterId?: CharacterId;
	className?: string;
}

export function CharacterIcon({
	characterId,
	className = "h-6 w-6",
}: CharacterIconProps) {
	const src =
		characterId === undefined ? undefined : iconPath(characterId);
	if (!src) {
		return (
			<span
				aria-hidden="true"
				className={`${className} inline-block shrink-0 bg-white/10`}
			/>
		);
	}
	return (
		<img
			src={src}
			alt=""
			width={24}
			height={24}
			loading="lazy"
			className={`${className} shrink-0 bg-white/10`}
		/>
	);
}
