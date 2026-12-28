/**
 * After Its Kind: the rules, as pure functions on a plain state.
 *
 * The table has category slots across the top, columns of cards below (the
 * lower cards face down) and a draw pile with its face-up waste. A category
 * card opens an empty slot; that category's words then stack onto it, and when
 * the last one lands the category is complete and the slot is free again.
 * In the columns a word may go onto a word of its own category (or onto that
 * category's card); a column's face-up run of one category moves together; an
 * empty column takes anything. Every move, draw and turn of the pile costs one
 * move from the level's allowance.
 *
 * The same code runs the game, the hint (`solve` from the current table) and
 * the level builder (`scripts/word-match/build-levels.ts`), which proves every
 * deal solvable before it ships.
 */

export interface LevelCat {
  /** Bank category id. */
  id: string;
  name: string;
  words: { word: string; ref: string }[];
}

/** A card: its category (index into the level's cats) and word index, or -1 for the category card. */
export interface Card {
  c: number;
  w: number;
}

export interface LevelData {
  n: number;
  cats: LevelCat[];
  slots: number;
  /** Card indices per column, bottom to top. */
  cols: number[][];
  /** How many cards at the bottom of each column start face down. */
  hidden: number[];
  /** Draw pile, top last. */
  stock: number[];
  /** Move allowance. */
  moves: number;
  /** Moves in the builder's solution (for the record). */
  par: number;
  cards: Card[];
}

export interface Slot {
  c: number;
  /** Words placed so far. */
  n: number;
}

export interface State {
  cols: number[][];
  hidden: number[];
  stock: number[];
  waste: number[];
  slots: (Slot | null)[];
  done: boolean[];
  movesLeft: number;
  /** Index of the wild column in `cols`, or -1. */
  wild: number;
}

export type Src = { k: 'col'; i: number } | { k: 'waste' };
export type Dst = { k: 'col'; i: number } | { k: 'slot'; i: number };
export type Move = { t: 'draw' } | { t: 'move'; from: Src; to: Dst; n: number };

export interface Ctx {
  cards: Card[];
  /** Words per category. */
  size: number[];
}

export const ctxOf = (l: Pick<LevelData, 'cards' | 'cats'>): Ctx => ({
  cards: l.cards,
  size: l.cats.map((c) => c.words.length),
});

export function initial(l: LevelData): State {
  return {
    cols: l.cols.map((c) => c.slice()),
    hidden: l.hidden.slice(),
    stock: l.stock.slice(),
    waste: [],
    slots: Array.from({ length: l.slots }, () => null),
    done: l.cats.map(() => false),
    movesLeft: l.moves,
    wild: -1,
  };
}

export const clone = (s: State): State => ({
  cols: s.cols.map((c) => c.slice()),
  hidden: s.hidden.slice(),
  stock: s.stock.slice(),
  waste: s.waste.slice(),
  slots: s.slots.map((x) => (x ? { ...x } : null)),
  done: s.done.slice(),
  movesLeft: s.movesLeft,
  wild: s.wild,
});

export const won = (s: State) => s.done.every(Boolean);

/** The longest movable run on top of column i (face-up, one category, words only, or the category card under its words). */
export function runLen(s: State, ctx: Ctx, i: number): number {
  const col = s.cols[i];
  const top = col.length - 1;
  if (top < s.hidden[i]) return 0;
  const tc = ctx.cards[col[top]];
  if (tc.w < 0) return 1;
  let k = 1;
  while (top - k >= s.hidden[i]) {
    const card = ctx.cards[col[top - k]];
    if (card.c !== tc.c) break;
    k++;
    if (card.w < 0) break;
  }
  return k;
}

/** The cards a move would carry, bottom first. */
function carried(s: State, m: Extract<Move, { t: 'move' }>): number[] {
  if (m.from.k === 'waste') return s.waste.length ? [s.waste[s.waste.length - 1]] : [];
  const col = s.cols[m.from.i];
  return col.slice(col.length - m.n);
}

export function canMove(s: State, ctx: Ctx, m: Move): boolean {
  if (s.movesLeft <= 0) return false;
  if (m.t === 'draw') return s.stock.length > 0 || s.waste.length > 0;
  if (m.n < 1) return false;
  if (m.from.k === 'waste') {
    if (!s.waste.length || m.n !== 1) return false;
  } else {
    if (m.to.k === 'col' && m.to.i === m.from.i) return false;
    if (m.n > runLen(s, ctx, m.from.i)) return false;
  }
  const run = carried(s, m).map((x) => ctx.cards[x]);
  const base = run[0];
  const cat = base.c;
  // A category card can only be the bottom of what moves.
  if (run.slice(1).some((x) => x.w < 0 || x.c !== cat)) return false;
  if (m.to.k === 'slot') {
    const slot = s.slots[m.to.i];
    if (!slot) return base.w < 0;
    return base.w >= 0 && slot.c === cat;
  }
  const dest = s.cols[m.to.i];
  if (!dest.length) return true;
  if (dest.length <= s.hidden[m.to.i]) return false;
  const top = ctx.cards[dest[dest.length - 1]];
  return base.w >= 0 && top.c === cat;
}

/** Applies a legal move; returns the categories it completed. */
export function apply(s: State, ctx: Ctx, m: Move): number[] {
  s.movesLeft--;
  if (m.t === 'draw') {
    if (s.stock.length) s.waste.push(s.stock.pop()!);
    else {
      s.stock = s.waste.reverse();
      s.waste = [];
    }
    return [];
  }
  let run: number[];
  if (m.from.k === 'waste') run = [s.waste.pop()!];
  else {
    const col = s.cols[m.from.i];
    run = col.splice(col.length - m.n, m.n);
    if (col.length && col.length <= s.hidden[m.from.i]) s.hidden[m.from.i] = col.length - 1;
  }
  const completed: number[] = [];
  if (m.to.k === 'slot') {
    let slot = s.slots[m.to.i];
    for (const x of run) {
      const card = ctx.cards[x];
      if (card.w < 0) slot = { c: card.c, n: 0 };
      else slot!.n++;
    }
    if (slot && slot.n >= ctx.size[slot.c]) {
      s.done[slot.c] = true;
      completed.push(slot.c);
      slot = null;
    }
    s.slots[m.to.i] = slot;
  } else s.cols[m.to.i].push(...run);
  // The wild column goes once it has been used and emptied.
  if (s.wild >= 0 && m.from.k === 'col' && m.from.i === s.wild && !s.cols[s.wild].length) removeWild(s);
  return completed;
}

function removeWild(s: State) {
  s.cols.splice(s.wild, 1);
  s.hidden.splice(s.wild, 1);
  s.wild = -1;
}

/** Every legal move, most useful first (the order the hint and solver try them). */
export function legalMoves(s: State, ctx: Ctx): Move[] {
  if (s.movesLeft <= 0) return [];
  const out: { m: Move; score: number }[] = [];
  const srcs: { src: Src; max: number }[] = [];
  s.cols.forEach((_, i) => {
    const r = runLen(s, ctx, i);
    if (r) srcs.push({ src: { k: 'col', i }, max: r });
  });
  if (s.waste.length) srcs.push({ src: { k: 'waste' }, max: 1 });
  for (const { src, max } of srcs) {
    for (let n = max; n >= 1; n--) {
      const tryTo = (to: Dst, score: number) => {
        const m: Move = { t: 'move', from: src, to, n };
        if (canMove(s, ctx, m)) out.push({ m, score });
      };
      // Into the slots.
      s.slots.forEach((slot, i) => tryTo({ k: 'slot', i }, slot ? 100 + n : 60));
      // Onto other columns: only whole runs, and only where it changes something.
      if (src.k === 'col' && n !== max) continue;
      const fromCol = src.k === 'col' ? s.cols[src.i] : null;
      const uncovers = fromCol && src.k === 'col' ? fromCol.length - n <= s.hidden[src.i] && fromCol.length - n > 0 : false;
      const emptiesCol = fromCol ? fromCol.length === n : false;
      let emptyTried = false;
      s.cols.forEach((dest, i) => {
        if (src.k === 'col' && src.i === i) return;
        if (!dest.length) {
          // One empty column is as good as another; a lone run gains nothing by moving to one.
          if (emptyTried || emptiesCol) return;
          emptyTried = true;
          tryTo({ k: 'col', i }, uncovers ? 40 : src.k === 'waste' ? 20 : 5);
          return;
        }
        tryTo({ k: 'col', i }, uncovers ? 50 : src.k === 'waste' ? 30 : 10);
      });
    }
  }
  if (s.stock.length || s.waste.length) out.push({ m: { t: 'draw' }, score: s.stock.length ? 15 : 3 });
  return out.sort((a, b) => b.score - a.score).map((x) => x.m);
}

/** No move can be made (with moves still left): the table is stuck. */
export const stuck = (s: State, ctx: Ctx) => s.movesLeft > 0 && !won(s) && legalMoves(s, ctx).length === 0;

export function key(s: State): string {
  const cols = s.cols.map((c, i) => `${s.hidden[i]}:${c.join(',')}`).sort().join('|');
  const slots = s.slots
    .map((x) => (x ? `${x.c}.${x.n}` : '-'))
    .sort()
    .join(',');
  return `${cols}/${s.stock.join(',')}/${s.waste.join(',')}/${slots}`;
}

/** Cards still on the table, and the face-down ones weighted more. */
function remaining(s: State, ctx: Ctx): number {
  let n = s.stock.length + s.waste.length;
  s.cols.forEach((c, i) => (n += c.length + s.hidden[i]));
  let open = 0;
  s.slots.forEach((x) => {
    if (x) open += ctx.size[x.c] - x.n;
  });
  return n + open * 0.1;
}

/**
 * Finds a way to clear the table (weighted best-first search). Returns the
 * moves, or null if none was found within `budget` states. The state's own
 * move allowance is ignored; callers compare the length with it.
 */
export function solve(start: State, ctx: Ctx, budget = 60000, weight = 2.5): Move[] | null {
  const s0 = clone(start);
  s0.movesLeft = 1e9;
  type Node = { s: State; g: number; f: number; prev: Node | null; m: Move | null };
  const heap: Node[] = [];
  const push = (n: Node) => {
    heap.push(n);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p].f <= heap[i].f) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l].f < heap[m].f) m = l;
        if (r < heap.length && heap[r].f < heap[m].f) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const seen = new Map<string, number>();
  push({ s: s0, g: 0, f: weight * remaining(s0, ctx), prev: null, m: null });
  seen.set(key(s0), 0);
  let expanded = 0;
  while (heap.length && expanded < budget) {
    const node = pop();
    if (won(node.s)) {
      const path: Move[] = [];
      for (let n: Node | null = node; n && n.m; n = n.prev) path.push(n.m);
      return path.reverse();
    }
    expanded++;
    for (const m of legalMoves(node.s, ctx)) {
      const s = clone(node.s);
      apply(s, ctx, m);
      const k = key(s);
      const g = node.g + 1;
      const was = seen.get(k);
      if (was !== undefined && was <= g) continue;
      seen.set(k, g);
      push({ s, g, f: g + weight * remaining(s, ctx), prev: node, m });
    }
  }
  return null;
}

/** Deterministic random numbers (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffleInPlace<T>(a: T[], r: () => number) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Shuffle helper: mixes every face-down card (in the columns and the draw pile) among the face-down places. */
export function shuffleHidden(s: State, seed: number) {
  const r = rng(seed);
  const pool: number[] = [];
  s.cols.forEach((c, i) => pool.push(...c.slice(0, s.hidden[i])));
  pool.push(...s.stock);
  shuffleInPlace(pool, r);
  let k = 0;
  s.cols.forEach((c, i) => {
    for (let j = 0; j < s.hidden[i]; j++) c[j] = pool[k++];
  });
  for (let j = 0; j < s.stock.length; j++) s.stock[j] = pool[k++];
}

/** Wildcard helper: an extra column that takes any card or run. */
export function addWild(s: State): boolean {
  if (s.wild >= 0) return false;
  s.cols.push([]);
  s.hidden.push(0);
  s.wild = s.cols.length - 1;
  return true;
}
