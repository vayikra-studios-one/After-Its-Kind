/**
 * Plays every level with a player that cannot see face-down cards: it takes
 * the most useful-looking move (sometimes the second or third), never repeats
 * a table it has seen, and loses when the moves run out. Prints the win rate
 * per level, as a check on the move allowances.
 */
import levelsJson from '../../src/content/games/wordMatch/levels.json';
import { type LevelData, apply, ctxOf, initial, key, legalMoves, rng, won } from '../../src/features/games/word-match/engine';
import { withCards } from '../../src/features/games/word-match/levels';

const TRIES = Number(process.argv[2] ?? 60);
for (const raw of levelsJson as Omit<LevelData, 'cards'>[]) {
  const level = withCards(raw);
  const ctx = ctxOf(level);
  let wins = 0;
  let used = 0;
  for (let t = 0; t < TRIES; t++) {
    const r = rng(t * 31 + level.n);
    const s = initial(level);
    const seen = new Set([key(s)]);
    while (!won(s) && s.movesLeft > 0) {
      const moves = legalMoves(s, ctx).filter((m) => {
        const c = JSON.parse(JSON.stringify(s));
        apply(c, ctx, m);
        return !seen.has(key(c));
      });
      if (!moves.length) break;
      const pick = r() < 0.75 ? 0 : Math.floor(r() * Math.min(3, moves.length));
      apply(s, ctx, moves[pick]);
      seen.add(key(s));
    }
    if (won(s)) {
      wins++;
      used += level.moves - s.movesLeft;
    }
  }
  console.log(`L${String(level.n).padStart(2)} moves ${String(level.moves).padStart(3)} par ${String(level.par).padStart(3)}  blind wins ${String(Math.round((wins / TRIES) * 100)).padStart(3)}%${wins ? `  avg ${Math.round(used / wins)}` : ''}`);
}
