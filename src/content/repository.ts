/** The game's own entry (as the VAYIKRa app lists it). */
import type { GameDefinition, Id } from './schema';

const GAME: GameDefinition = {
  "id": "word-match",
  "title": "After Its Kind",
  "kicker": "Word Match",
  "summary": "A solitaire-style word game. Sort the people, places, creatures, plants, things and teachings of the Bible into their groups before the moves run out. Sixty levels, and every word is in the NKJV with the verse it comes from.",
  "status": "playable",
  "people": [],
  "places": []
};

export const getGame = (id: Id): GameDefinition | undefined => (id === GAME.id ? GAME : undefined);
