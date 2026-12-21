import {
	getName,
	type CharacterId,
} from "#src/uni2/domain/models/character";

// Character portrait from public/uni2/ir/chars/{Name}.png. Pass a CharacterId;
// the component resolves the file itself, so consumers never deal with paths
// and it works the same wherever it is rendered. An unknown or missing id
// renders a neutral placeholder.
export interface CharacterIconProps {
	characterId?: CharacterId;
	className?: string;
}

export function CharacterIcon({
	characterId,
	className = "h-6 w-6",
}: CharacterIconProps) {
	const name =
		characterId === undefined ? undefined : getName(characterId);
	if (!name) {
		return (
			<span
				aria-hidden="true"
				className={`${className} inline-block shrink-0 bg-white/10`}
			/>
		);
	}
	return (
		<img
			src={`/uni2/ir/chars/${name}.png`}
			alt=""
			width={24}
			height={24}
			loading="lazy"
			className={`${className} shrink-0 bg-white/10`}
		/>
	);
}
