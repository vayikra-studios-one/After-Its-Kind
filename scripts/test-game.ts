export {};
/** Checks before publishing: the levels, the groups dealt into them, and what is saved. */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
  key: (i: number) => [...mem.keys()][i] ?? null,
  get length() {
    return mem.size;
  },
};

const { LEVELS, dealLevel, getLevel } = await import('../src/features/games/word-match/levels');
const { ctxOf, initial, solve } = await import('../src/features/games/word-match/engine');
const store = await import('../src/lib/store');
const { checkBank } = await import('./word-match/check-bank');
const verses = (await import('../src/content/games/wordMatch/verses.json')).default as Record<string, string>;

let fail = 0;
const ok = (name: string, cond: boolean) => {
  if (!cond) {
    fail++;
    console.log('✗', name);
  } else console.log('✓', name);
};

ok('sixty levels', LEVELS.length === 60);
const bankErrors = checkBank();
bankErrors.slice(0, 5).forEach((e) => console.log('  ', e));
ok('every word is in its verse (check-bank)', bankErrors.length === 0);
let same = true;
let unique = true;
let quoted = true;
for (let n = 1; n <= LEVELS.length; n++) {
  for (let t = 0; t < 10; t++) {
    const l = dealLevel(n, Math.random, []);
    const base = getLevel(n);
    if (l.cards.length !== base.cards.length || l.cats.some((c, i) => c.words.length !== base.cats[i].words.length)) same = false;
    const words = l.cats.flatMap((c) => c.words.map((w) => w.word.toLowerCase()));
    if (new Set(words).size !== words.length) unique = false;
    if (l.cats.some((c) => c.words.some((w) => !verses[w.ref]))) quoted = false;
  }
}
ok('dealt levels keep their layout', same);
ok('no word twice in a level', unique);
ok('every word has its verse', quoted);
for (const n of [10, 40, 60]) {
  const l = dealLevel(n, Math.random, []);
  ok(`level ${n} dealt with other groups still solves`, !!solve(initial({ ...l, moves: 1e9 }), ctxOf(l), 120000, 1.6));
}
store.saveWordMatch({ done: { 1: 5 }, inv: { ...store.WM_START }, rewarded: [] });
ok('progress is saved under the game’s own prefix (carried by the bridge)', [...mem.keys()].every((k) => k.startsWith(store.PREFIX)));
ok('completed levels are reported', store.completedLevels().join() === '1');

if (fail) process.exit(1);
