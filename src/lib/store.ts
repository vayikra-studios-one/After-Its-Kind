/**
 * After Its Kind's saved progress, on this device (and, inside the VAYIKRa app, with the player's
 * account: every key here starts with "after-its-kind:", which the bridge carries; see
 * vayikraBridge.ts). Same shape as when the game was part of the app, so a player's progress from
 * then is handed over as it was.
 */
import { useEffect, useState } from 'react';
import { isAdmin, onAdmin } from '../vayikraBridge';

export const PREFIX = 'after-its-kind:';
const WM_KEY = `${PREFIX}progress`;

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
onAdmin(emit);

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage is optional */
  }
  emit();
}

export type Helper = 'undo' | 'hint' | 'shuffle' | 'wild';

export interface WordMatchProgress {
  /** Completed levels: the most moves left at the end. */
  done: Record<number, number>;
  /** Helpers in hand. */
  inv: Record<Helper, number>;
  /** Levels whose reward has been given (each only once). */
  rewarded: number[];
}

/** A new player starts with no helpers: they are earned by finishing levels (see `rewardsFor`). */
export const WM_START: Record<Helper, number> = { undo: 0, hint: 0, shuffle: 0, wild: 0 };

export const getWordMatch = (): WordMatchProgress => {
  const p = read<Partial<WordMatchProgress>>(WM_KEY, {});
  return { done: p.done ?? {}, inv: { ...WM_START, ...p.inv }, rewarded: p.rewarded ?? [] };
};

export function saveWordMatch(p: WordMatchProgress) {
  write(WM_KEY, p);
}

/** The levels completed (for the app's Game record). */
export const completedLevels = (): number[] =>
  Object.keys(getWordMatch().done)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 1)
    .sort((a, b) => a - b);

export function resetWordMatch() {
  write(WM_KEY, {});
}

/** The app's administrators can open every level without finishing the ones before. */
export const allLevelsOpen = () => isAdmin();

export const canPlayWordLevel = (n: number) => allLevelsOpen() || n <= 1 || getWordMatch().done[n - 1] !== undefined;

/** Re-render when progress changes. */
export function useStore<T>(get: () => T): T {
  const [v, setV] = useState(get);
  useEffect(() => {
    const l = () => setV(get());
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return v;
}
