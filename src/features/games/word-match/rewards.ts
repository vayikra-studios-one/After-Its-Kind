import type { Helper, WordMatchProgress } from '../../../lib/store';

export const HELPER_LABEL: Record<Helper, string> = {
  undo: 'Undo',
  hint: 'Hint',
  shuffle: 'Shuffle',
  wild: 'Wildcard',
};

export const HELPER_TEXT: Record<Helper, string> = {
  undo: 'Takes back your last move, and gives the move back.',
  hint: 'Shows a move that leads to clearing the table.',
  shuffle: 'Mixes every face-down card among the face-down places.',
  wild: 'Adds a wild column that takes any card or stack. It goes once you empty it.',
};

/** Helpers open up as the levels go on: from these levels each can be used, once you have one. */
export const UNLOCK: Record<Helper, number> = { undo: 1, hint: 1, shuffle: 6, wild: 12 };

/**
 * What finishing level n for the first time gives. A new player has no helpers; they are earned:
 * an Undo for level 1, a Hint for level 2, then one helper for every third level finished, in
 * turn among those open by then; Shuffle and Wildcard each arrive as a gift on the level before
 * they open.
 */
export function rewardsFor(n: number): Helper[] {
  const out: Helper[] = [];
  if (n === 1) out.push('undo');
  if (n === 2) out.push('hint');
  (Object.keys(UNLOCK) as Helper[]).forEach((h) => {
    if (UNLOCK[h] > 1 && UNLOCK[h] === n + 1) out.push(h);
  });
  if (n >= 3 && n % 3 === 0) {
    const open = (['undo', 'hint', 'shuffle', 'wild'] as Helper[]).filter((h) => UNLOCK[h] <= n + 1);
    out.push(open[(n / 3 - 1) % open.length]);
  }
  return out;
}

/** Records a completed level and gives its rewards (once). Returns what was given. */
export function completeLevel(p: WordMatchProgress, n: number, movesLeft: number): Helper[] {
  p.done[n] = Math.max(p.done[n] ?? -1, movesLeft);
  if (p.rewarded.includes(n)) return [];
  p.rewarded.push(n);
  const got = rewardsFor(n);
  got.forEach((h) => (p.inv[h] += 1));
  return got;
}
