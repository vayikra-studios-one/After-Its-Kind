import levelsJson from '../../../content/games/wordMatch/levels.json';
import type { Card, LevelData } from './engine';
import { itemOverride } from '../../../lib/content/store';
import { CATEGORIES, type Category } from '../../../content/games/wordMatch/bank';

type RawLevel = Omit<LevelData, 'cards'>;

/** The cards of a level: each category's card, then its words, in category order. */
export function withCards(raw: RawLevel): LevelData {
  const cards: Card[] = [];
  raw.cats.forEach((c, ci) => {
    cards.push({ c: ci, w: -1 });
    c.words.forEach((_, wi) => cards.push({ c: ci, w: wi }));
  });
  return { ...raw, cards };
}

/** As made (the editor's originals). */
export const LEVELS_ORIGINAL = levelsJson as RawLevel[];

/** A category's name and words with Admin → Content's changes (the same number of words: the layout depends on it). */
function edited(raw: RawLevel): RawLevel {
  return {
    ...raw,
    cats: raw.cats.map((c) => {
      const patch = itemOverride<RawLevel['cats'][number]>('wordmatch', `${raw.n}/${c.id}`)?.patch;
      if (!patch) return c;
      const words = Array.isArray(patch.words) && patch.words.length === c.words.length ? patch.words : c.words;
      return { ...c, name: typeof patch.name === 'string' && patch.name.trim() ? patch.name : c.name, words };
    }),
  };
}

export const LEVELS: LevelData[] = LEVELS_ORIGINAL.map(edited).map(withCards);
export const getLevel = (n: number) => LEVELS[n - 1];

// ─────────────────────────────── New categories favoured


/** Categories this player has met (on this device), so new ones can be favoured. */
const MET_KEY = 'after-its-kind:met';
/** How much likelier a category the player hasn't met is to be dealt than one they have. */
export const NEW_CATEGORY_WEIGHT = 2;
/** The first levels teach the game and stay exactly as made. */
const FIXED_LEVELS = 3;

export function metCategories(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(MET_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function markCategoriesMet(ids: string[]) {
  try {
    localStorage.setItem(MET_KEY, JSON.stringify([...new Set([...metCategories(), ...ids])]));
  } catch {
    /* storage is optional */
  }
}

/** The hardest categories a level may use (as when the levels were built). */
const maxTier = (n: number) => (n <= 8 ? 1 : n <= 24 ? 2 : 3);

const sameWord = (a: { words: { word: string }[] }, b: { words: { word: string }[] }) =>
  a.words.some((w) => b.words.some((x) => x.word.toLowerCase() === w.word.toLowerCase()));
const clashes = (a: Category, b: Category) => !!(a.clash?.includes(b.id) || b.clash?.includes(a.id) || sameWord(a, b));

/**
 * The level as this player will play it. Its layout is the one that was built and solved, but each
 * category in it may be swapped for another from the bank with at least as many words (only that
 * many are dealt, so the cards fall exactly as before and the level plays the same). Categories the
 * player has never met are twice as likely to be chosen as ones they have, so each level brings new
 * ones; the built category stays a candidate too. A swap keeps to the same family (people,
 * places…) when it can, never clashes with the level's other categories, and respects the level's
 * difficulty tier. The first three levels are never changed.
 */
export function dealLevel(n: number, rand: () => number = Math.random, met: string[] = metCategories()): LevelData {
  const base = getLevel(n);
  if (!base || n <= FIXED_LEVELS) return base;
  const byId = new Map(CATEGORIES.map((c) => [c.id, c]));
  const known = new Set(met);
  const cats = base.cats.map((c) => ({ ...c }));
  const chosen: (Category | undefined)[] = base.cats.map((c) => byId.get(c.id));
  for (let i = 0; i < cats.length; i++) {
    const orig = chosen[i];
    const need = cats[i].words.length;
    const others = chosen.filter((_, j) => j !== i);
    const fits = (c: Category) =>
      c.words.length >= need &&
      !others.some((o) => o && (o.id === c.id || clashes(o, c))) &&
      !cats.some((o, j) => j !== i && sameWord(o, c));
    let pool = CATEGORIES.filter((c) => c.tier <= Math.max(maxTier(n), orig?.tier ?? 1) && fits(c));
    const family = orig ? pool.filter((c) => c.group === orig.group) : [];
    if (family.length >= 3) pool = family;
    if (orig && !pool.includes(orig)) continue; // the built category no longer fits beside the others: keep it
    if (!pool.length) continue;
    const weights = pool.map((c) => (known.has(c.id) ? 1 : NEW_CATEGORY_WEIGHT));
    let t = rand() * weights.reduce((a, b) => a + b, 0);
    let k = 0;
    while (k < pool.length - 1 && t >= weights[k]) t -= weights[k++];
    const pick = pool[k];
    if (pick.id === base.cats[i].id) continue; // the built one (with any Admin edits) stays as it is
    // Deal as many of its words as the slot holds, chosen at random.
    const words = pick.words.slice();
    for (let a = words.length - 1; a > 0; a--) {
      const b = Math.floor(rand() * (a + 1));
      [words[a], words[b]] = [words[b], words[a]];
    }
    cats[i] = { id: pick.id, name: pick.name, words: words.slice(0, need) };
    chosen[i] = pick;
  }
  return withCards({ ...base, cats });
}

/** A level dealt ahead (as it is chosen, so its transition can show its first family), taken once by the table. */
const prepared = new Map<number, LevelData>();

export function prepareLevel(n: number): LevelData {
  const l = dealLevel(n);
  prepared.set(n, l);
  return l;
}

export function takeLevel(n: number): LevelData {
  const l = prepared.get(n);
  prepared.delete(n);
  return l ?? dealLevel(n);
}

/** The family (people, places…) of a dealt level's first group. */
export function firstGroup(l: LevelData): string {
  return CATEGORIES.find((c) => c.id === l.cats[0]?.id)?.group ?? 'things';
}
