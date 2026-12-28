/**
 * Checks the After Its Kind word bank: every word is in its NKJV verse
 * (each significant word of the card, allowing plurals and possessives), every
 * verse is stored, and no category repeats a word.
 */
import { CATEGORIES } from '../../src/content/games/wordMatch/bank';
import verses from '../../src/content/games/wordMatch/verses.json';

const V = verses as Record<string, string>;
const SMALL = new Set(['the', 'of', 'in', 'who', 'are', 'those', 'a', 'and']);
const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z' -]/g, ' ');

export function checkBank(): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const c of CATEGORIES) {
    if (ids.has(c.id)) errors.push(`duplicate category ${c.id}`);
    ids.add(c.id);
    if (c.words.length < 3) errors.push(`${c.id}: fewer than three words`);
    const seen = new Set<string>();
    for (const w of c.words) {
      if (seen.has(w.word)) errors.push(`${c.id}: ${w.word} twice`);
      seen.add(w.word);
      const text = V[w.ref];
      if (!text) {
        errors.push(`${c.id}: no verse stored for ${w.ref}`);
        continue;
      }
      const hay = ' ' + norm(text).replace(/-/g, ' ') + ' ';
      for (const part of norm(w.word).replace(/-/g, ' ').split(/\s+/).filter((p) => p && !SMALL.has(p))) {
        const stem = part.replace(/(es|s)$/, '');
        const ok = new RegExp(`[ ]${stem.replace(/'/g, "'")}(s|es|'s)?[ ',]`).test(hay) || hay.includes(` ${part}`);
        if (!ok) errors.push(`${c.id}: "${w.word}" not found in ${w.ref}`);
      }
    }
    for (const x of c.clash ?? []) if (!CATEGORIES.some((y) => y.id === x)) errors.push(`${c.id}: unknown clash ${x}`);
  }
  const used = new Set(CATEGORIES.flatMap((c) => c.words.map((w) => w.ref)));
  for (const r of Object.keys(V)) if (!used.has(r)) errors.push(`verse ${r} is stored but no word uses it`);
  return errors;
}

if (process.argv[1]?.includes('check-bank')) {
  const e = checkBank();
  console.log(e.length ? e.join('\n') : `word bank OK: ${CATEGORIES.length} categories, ${CATEGORIES.reduce((a, c) => a + c.words.length, 0)} words, ${Object.keys(V).length} verses`);
  if (e.length) process.exit(1);
}
