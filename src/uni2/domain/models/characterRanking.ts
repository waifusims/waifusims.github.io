import type { CharacterId } from "#src/uni2/domain/models/character";
import { Uni2PlayerId } from "#src/uni2/domain/models/player";

export interface Uni2CharacterRanking {
	characterId: CharacterId;
	ir: number | null;
	rip: number;
}

export interface Uni2PlayerCharacterRanking {
	playerId: Uni2PlayerId;
	characterRanking: Uni2CharacterRanking;
}