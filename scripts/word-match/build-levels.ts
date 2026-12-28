/**
 * Builds the 60 levels of After Its Kind into
 * src/content/games/wordMatch/levels.json.
 *
 * For each level: pick categories (never two that clash or share a word),
 * deal them out with a seeded shuffle, and solve the deal. A deal ships only
 * if the solver clears it; the move allowance is the solver's best solution
 * plus a margin that narrows as the levels go on.
 *
 *   npx tsx scripts/word-match/build-levels.ts
 */
import { writeFileSync } from 'node:fs';
import { CATEGORIES, type Category } from '../../src/content/games/wordMatch/bank';
import { checkBank } from './check-bank';
import {
  type Card,
  type LevelData,
  ctxOf,
  apply,
  clone,
  initial,
  key,
  legalMoves,
  rng,
  won,
  shuffleInPlace,
  solve,
} from '../../src/features/games/word-match/engine';

export const LEVELS = 60;

/** The difficulty curve. */
export function params(n: number) {
  const cats = n <= 3 ? 2 : n <= 9 ? 3 : n <= 19 ? 4 : n <= 29 ? 5 : n <= 39 ? 6 : n <= 49 ? 7 : 8;
  const minW = n <= 9 ? 3 : n <= 29 ? 3 : 4;
  const maxW = n <= 5 ? 3 : n <= 14 ? 4 : n <= 29 ? 5 : 6;
  const slots = n <= 2 ? 2 : n <= 14 ? 2 : n <= 34 ? 3 : 4;
  const cols = n <= 3 ? 3 : n <= 19 ? 4 : 5;
  const stockFrac = n <= 2 ? 0 : n <= 9 ? 0.2 : n <= 29 ? 0.3 : 0.38;
  /** Levels 1–2 lie face up, to learn the rules on. */
  // Every level, from the first, deals the cards under the top of each column face down
  const faceUp = false;
  const maxTier = n <= 8 ? 1 : n <= 24 ? 2 : 3;
  /** From here on, categories tend to come from the same family (all people, all places…). */
  const sameGroup = n >= 25 ? 0.55 : n >= 15 ? 0.25 : 0;
  /**
   * The share of games a careful player who cannot see the face-down cards
   * should finish within the allowance (see `blindPlays`).
   */
  const target = n <= 8 ? 1 : n <= 20 ? 0.9 : n <= 35 ? 0.8 : n <= 50 ? 0.7 : 0.6;
  return { cats, minW, maxW, slots, cols, stockFrac, faceUp, maxTier, sameGroup, target };
}

const clashes = (a: Category, b: Category) =>
  a.clash?.includes(b.id) ||
  b.clash?.includes(a.id) ||
  a.words.some((w) => b.words.some((x) => x.word.toLowerCase() === w.word.toLowerCase()));

const uses = new Map<string, number>();

function pickCats(n: number, r: () => number): Category[] {
  const p = params(n);
  for (let attempt = 0; attempt < 200; attempt++) {
    const chosen: Category[] = [];
    while (chosen.length < p.cats) {
      let pool = CATEGORIES.filter(
        (c) => c.tier <= p.maxTier && !chosen.includes(c) && !chosen.some((x) => clashes(x, c)) && c.words.length >= p.minW,
      );
      if (chosen.length && r() < p.sameGroup) {
        const same = pool.filter((c) => c.group === chosen[chosen.length - 1].group);
        if (same.length) pool = same;
      }
      if (!pool.length) break;
      const weights = pool.map((c) => {
        const u = uses.get(c.id) ?? 0;
        // Harder levels lean on the less familiar categories.
        const tierBoost = n > 30 ? c.tier : 1;
        return tierBoost / (1 + u * u * 2);
      });
      let t = r() * weights.reduce((a, b) => a + b, 0);
      let i = 0;
      while (t > weights[i]) t -= weights[i++];
      chosen.push(pool[Math.min(i, pool.length - 1)]);
    }
    if (chosen.length === p.cats) return chosen;
  }
  throw new Error(`level ${n}: could not choose categories`);
}

function deal(n: number, seed: number, cats: Category[]): LevelData | null {
  const p = params(n);
  const r = rng(seed);
  const levelCats = cats.map((c) => {
    const k = Math.min(c.words.length, p.minW + Math.floor(r() * (p.maxW - p.minW + 1)));
    const words = shuffleInPlace(c.words.slice(), r).slice(0, k);
    return { id: c.id, name: c.name, words };
  });
  const cards: Card[] = [];
  levelCats.forEach((c, ci) => {
    cards.push({ c: ci, w: -1 });
    c.words.forEach((_, wi) => cards.push({ c: ci, w: wi }));
  });
  const order = shuffleInPlace(
    cards.map((_, i) => i),
    r,
  );
  const stockN = Math.round(cards.length * p.stockFrac);
  const stock = order.slice(0, stockN);
  const rest = order.slice(stockN);
  // Columns grow taller to the right, like a solitaire tableau.
  const cols: number[][] = Array.from({ length: p.cols }, () => []);
  const weights = cols.map((_, i) => 1 + i * 0.35);
  const total = weights.reduce((a, b) => a + b, 0);
  let k = 0;
  cols.forEach((c, i) => {
    const h = i === cols.length - 1 ? rest.length - k : Math.max(1, Math.round((rest.length * weights[i]) / total));
    for (let j = 0; j < h && k < rest.length; j++) c.push(rest[k++]);
  });
  if (cols.some((c) => !c.length)) return null;
  const hidden = cols.map((c) => (p.faceUp ? 0 : c.length - 1));
  const level: LevelData = { n, cats: levelCats, slots: p.slots, cols, hidden, stock, moves: 0, par: 0, cards };
  const ctx = ctxOf(level);
  let best: number | null = null;
  for (const w of [1.6, 2.5, 4]) {
    const sol = solve(initial({ ...level, moves: 1e9 }), ctx, 120000, w);
    if (sol && (best === null || sol.length < best)) best = sol.length;
  }
  if (best === null) return null;
  // A deal that clears without ever turning the pile or digging is too easy past the first levels.
  if (n > 3 && best < cards.length * 0.6) return null;
  level.par = best;
  const plays = blindPlays(level, 40);
  // The allowance: enough for the target share of blind games, never less than par + 2.
  const need = plays[Math.min(plays.length - 1, Math.ceil(plays.length * p.target) - 1)];
  // Early levels are forgiving whatever the blind player managed.
  const floor = Math.ceil(best * (n <= 10 ? 1.5 : n <= 20 ? 1.3 : n <= 35 ? 1.15 : 1.08));
  level.moves = Math.max(best + 2, floor, Number.isFinite(need) ? need : Math.ceil(best * 1.6));
  return level;
}

/**
 * Moves used by a player who cannot see face-down cards, over `tries` games
 * (sorted; Infinity where it got stuck). It takes the most useful-looking move,
 * sometimes the second or third, and never returns to a table it has seen.
 */
export function blindPlays(level: LevelData, tries: number): number[] {
  const ctx = ctxOf(level);
  const out: number[] = [];
  for (let t = 0; t < tries; t++) {
    const r = rng(t * 31 + level.n);
    const s = initial({ ...level, moves: 100000 });
    const seen = new Set([key(s)]);
    let used = 0;
    while (!won(s)) {
      const moves = legalMoves(s, ctx).filter((m) => {
        const c = clone(s);
        apply(c, ctx, m);
        return !seen.has(key(c));
      });
      if (!moves.length) break;
      const pick = r() < 0.7 ? 0 : Math.floor(r() * Math.min(3, moves.length));
      apply(s, ctx, moves[pick]);
      seen.add(key(s));
      used++;
    }
    out.push(won(s) ? used : Infinity);
  }
  return out.sort((a, b) => a - b);
}

const blindRate = (l: LevelData) => Math.round((blindPlays(l, 40).filter((x) => x <= l.moves).length / 40) * 100);

export function build(): LevelData[] {
  const errors = checkBank();
  if (errors.length) throw new Error(errors.join('\n'));
  const levels: LevelData[] = [];
  for (let n = 1; n <= LEVELS; n++) {
    const r = rng(7919 * n + 13);
    let level: LevelData | null = null;
    for (let attempt = 0; !level && attempt < 40; attempt++) {
      const cats = pickCats(n, r);
      level = deal(n, 1000 * n + attempt, cats);
    }
    if (!level) throw new Error(`level ${n}: no solvable deal`);
    level.cats.forEach((c) => uses.set(c.id, (uses.get(c.id) ?? 0) + 1));
    levels.push(level);
    console.log(
      `L${String(n).padStart(2)} ${level.cards.length} cards, ${level.slots} slots, ${level.cols.length} cols, stock ${level.stock.length}; par ${level.par}, moves ${level.moves} (blind ${blindRate(level)}%) · ${level.cats.map((c) => c.name).join(', ')}`,
    );
  }
  return levels;
}

if (process.argv[1]?.includes('build-levels')) {
  const levels = build().map(({ cards: _cards, ...rest }) => rest);
  writeFileSync('src/content/games/wordMatch/levels.json', JSON.stringify(levels));
  const unused = CATEGORIES.filter((c) => !uses.has(c.id)).map((c) => c.id);
  console.log(`wrote ${levels.length} levels; categories never used: ${unused.join(', ') || 'none'}`);
}
