import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import verses from '../../../content/games/wordMatch/verses.json';
import { Icon } from '../../../design/components/Icon';
import { navigate } from '../../../lib/router';
import { canPlayWordLevel, getWordMatch, saveWordMatch, type Helper } from '../../../lib/store';
import { useReducedMotion } from '../../../lib/useReducedMotion';
import {
  type Card,
  type Dst,
  type Move,
  type Src,
  type State,
  addWild,
  apply,
  canMove,
  clone,
  ctxOf,
  initial,
  legalMoves,
  runLen,
  shuffleHidden,
  solve,
  won,
} from './engine';
import { LEVELS, firstGroup, markCategoriesMet, prepareLevel, takeLevel } from './levels';
import { WM_GROUP_SHAPE, irisGo } from '../shared/iris';
import { HELPER_LABEL, HELPER_TEXT, UNLOCK, completeLevel } from './rewards';
import s from './WordMatch.module.css';
import { useSyncHold } from '../../../lib/sync/engine';
import { track, useLevelRun } from '../../../lib/analytics';
import { getGameVolume, onGameVolume } from '../../../lib/gameVolume';
import { getSettings } from '../../../lib/settings';
import { AFTER_ITS_KIND, LoopMusic } from '../david-vs-saul/play/music';
import { VolumeSliders } from '../shared/VolumeSliders';

/**
 * The game's music: one calm tune for every level, at the player's music volume (lib/gameVolume.ts;
 * 0 is off). It starts with the first tap, as browsers require, and stops when the level is left.
 */
function useGameMusic() {
  useEffect(() => {
    if (!getSettings().sound) return;
    const music = new LoopMusic(AFTER_ITS_KIND);
    const apply = (v: number) => {
      music.setVolume(v);
      if (v > 0) music.start();
      else music.stop();
    };
    // Browsers only start sound on a tap: begin on the first one
    const first = () => apply(getGameVolume().music);
    window.addEventListener('pointerdown', first, { once: true });
    const off = onGameVolume((v) => apply(v.music));
    const hidden = () => {
      if (document.hidden) music.stop();
      else if (getGameVolume().music > 0) music.start();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pointerdown', first);
      document.removeEventListener('visibilitychange', hidden);
      off();
      music.dispose();
    };
  }, []);
}

const VERSES = verses as Record<string, string>;
const EXIT = '/games/word-match';
const HELPERS: Helper[] = ['undo', 'hint', 'shuffle', 'wild'];

type End = { kind: 'won'; rewards: Helper[] } | { kind: 'out' } | { kind: 'stuck' };
type Hint = { src: Src; n: number; to: Dst } | { draw: true };
type Drag = { src: Src; n: number; x: number; y: number; dx: number; dy: number; ox: number; oy: number; moved: boolean; ids: number[] };

/**
 * Where "position: fixed" is measured from for an element: the screen, unless an ancestor has a
 * transform, filter or paint/layout containment (the app's frame does, so pop-ups stay inside it).
 * On a phone the frame fills the screen and this is 0, 0; on a computer the frame sits in the
 * middle of the window, and the dragged card must be placed relative to it to follow the pointer.
 */
function fixedOrigin(el: HTMLElement | null): { x: number; y: number } {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (cs.transform !== 'none' || cs.filter !== 'none' || cs.perspective !== 'none' || /paint|layout|strict|content/.test(cs.contain)) {
      const r = p.getBoundingClientRect();
      return { x: r.left + p.clientLeft, y: r.top + p.clientTop };
    }
  }
  return { x: 0, y: 0 };
}

const srcEq = (a: Src, b: Src) => a.k === b.k && (a.k === 'waste' || (b.k === 'col' && a.i === b.i));

/** Font size that fits a card's longest word on one line. */
function fitSize(text: string, w: number, max: number) {
  const longest = Math.max(...text.split(/\s+/).map((t) => t.length), 1);
  return Math.max(8.5, Math.min(max, (w * 1.42) / longest));
}

export function WordMatchPlay({ levelNumber }: { levelNumber: number }) {
  useGameMusic();
  const [volumeOpen, setVolumeOpen] = useState(false);
  useSyncHold(); // nothing from the account is applied mid-level
  const n = Math.min(Math.max(1, levelNumber), LEVELS.length);
  // Dealt once per visit to the level (Try again keeps it); new categories are favoured.
  const level = useMemo(() => takeLevel(n), [n]);
  useEffect(() => markCategoriesMet(level.cats.map((c) => c.id)), [level]);
  const ctx = useMemo(() => ctxOf(level), [level]);
  const reduced = useReducedMotion();

  const [game, setGame] = useState<State>(() => initial(level));
  const [history, setHistory] = useState<State[]>([]);
  const [inv, setInv] = useState(() => getWordMatch().inv);
  const [end, setEnd] = useState<End | null>(null);
  const [sheet, setSheet] = useState<number | null>(null);
  const [openVerse, setOpenVerse] = useState<string | null>(null);
  const [hint, setHint] = useState<Hint | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [shake, setShake] = useState<string | null>(null);
  const [landed, setLanded] = useState<number[]>([]);
  const [burst, setBurst] = useState<number | null>(null);
  const [helpInfo, setHelpInfo] = useState<Helper | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 390, h: 760 });

  // Analytics: each attempt at the level (Try again starts a new one), to a win, out of moves or stuck.
  const levelRun = useLevelRun('word-match', n);
  const helpersUsed = useRef(0);
  const startRun = useCallback(() => {
    helpersUsed.current = 0;
    levelRun.start({ moves: initial(level).movesLeft });
    if (n === 1) track('GAME_STARTED', { game_id: 'word-match' });
  }, [levelRun, level, n]);

  // Restart when the level changes.
  useEffect(() => {
    if (!canPlayWordLevel(n)) {
      navigate(EXIT);
      return;
    }
    setGame(initial(level));
    setHistory([]);
    setEnd(null);
    setSheet(null);
    setHint(null);
    setBurst(null);
    startRun();
  }, [n, level, startRun]);

  useEffect(() => {
    if (!end) return;
    if (end.kind === 'won') {
      levelRun.finish(true, { moves_left: game.movesLeft, rewards: end.rewards.length, helpers: helpersUsed.current });
      if (n === LEVELS.length) track('GAME_COMPLETED', { game_id: 'word-match', level: n });
    } else levelRun.finish(false, { reason: end.kind === 'out' ? 'out_of_moves' : 'stuck', helpers: helpersUsed.current });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [end]);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const pendingEnd = useRef<End | null>(null);

  const flash = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => setToast((t) => (t === text ? null : t)), 2200);
  }, []);

  // ───────────── Making moves

  const doMove = useCallback(
    (m: Move) => {
      if (end || sheet !== null || !canMove(game, ctx, m)) return false;
      const next = clone(game);
      const moving =
        m.t === 'move' ? (m.from.k === 'waste' ? [game.waste[game.waste.length - 1]] : game.cols[m.from.i].slice(-m.n)) : [];
      const done = apply(next, ctx, m);
      setHistory((h) => [...h.slice(-80), game]);
      setGame(next);
      setHint(null);
      setLanded(m.t === 'draw' ? next.waste.slice(-1) : moving);
      if (done.length) {
        setBurst(done[0]);
        window.setTimeout(() => setBurst(null), 900);
        window.setTimeout(() => setSheet(done[0]), reduced ? 0 : 650);
      }
      if (won(next)) {
        const p = getWordMatch();
        const rewards = completeLevel(p, n, next.movesLeft);
        saveWordMatch(p);
        setInv(p.inv);
        if (!done.length) setEnd({ kind: 'won', rewards });
        else pendingEnd.current = { kind: 'won', rewards };
      } else if (next.movesLeft <= 0) {
        const e: End = { kind: 'out' };
        if (done.length) pendingEnd.current = e;
        else window.setTimeout(() => setEnd(e), 350);
      } else if (!legalMoves(next, ctx).length) {
        const e: End = { kind: 'stuck' };
        if (done.length) pendingEnd.current = e;
        else window.setTimeout(() => setEnd(e), 350);
      }
      return true;
    },
    [game, ctx, end, sheet, n, reduced],
  );
  const closeSheet = () => {
    setSheet(null);
    setOpenVerse(null);
    if (pendingEnd.current) {
      setEnd(pendingEnd.current);
      pendingEnd.current = null;
    }
  };

  // ───────────── Dragging

  const onCardDown = (e: RPointerEvent, src: Src, count: number, ids: number[]) => {
    if (end || sheet !== null) return;
    e.preventDefault();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const o = fixedOrigin(rootRef.current);
    const d: Drag = { src, n: count, x: e.clientX, y: e.clientY, dx: e.clientX - rect.left, dy: e.clientY - rect.top, ox: o.x, oy: o.y, moved: false, ids };
    dragRef.current = d;
    setDrag(d);
  };

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const moved = d.moved || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 7;
      const nd = { ...d, moved, x: e.clientX, y: e.clientY };
      dragRef.current = nd;
      if (moved) setDrag(nd);
    };
    const up = (e: PointerEvent) => {
      const d = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (!d) return;
      const id = d.src.k === 'waste' ? 'waste' : `c${d.src.i}`;
      if (!d.moved) {
        // Cards move only by dragging them; a tap just says so
        flash('Drag a card to move it');
        return;
      }
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-drop]') as HTMLElement | null;
      if (!el) return;
      const [k, i] = el.dataset.drop!.split(':');
      const to: Dst = k === 'slot' ? { k: 'slot', i: Number(i) } : { k: 'col', i: Number(i) };
      if (!doMove({ t: 'move', from: d.src, to, n: d.n })) {
        setShake(id);
        window.setTimeout(() => setShake(null), 400);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  });

  // ───────────── Helpers

  const spend = (h: Helper) => {
    const p = getWordMatch();
    if (p.inv[h] <= 0) return false;
    p.inv[h]--;
    saveWordMatch(p);
    helpersUsed.current++;
    track('HELPER_USED', { game_id: 'word-match', level: n, metadata: { helper: h } });
    setInv(p.inv);
    return true;
  };

  const tapHelper = (h: Helper) => {
    if (n < UNLOCK[h]) {
      setHelpInfo(h);
      return;
    }
    if (inv[h] <= 0) {
      setHelpInfo(h);
      return;
    }
    if (h === 'undo') {
      if (!history.length) return flash('Nothing to undo yet');
      if (!spend('undo')) return;
      setGame(history[history.length - 1]);
      setHistory((x) => x.slice(0, -1));
      setEnd(null);
      setHint(null);
      return;
    }
    if (end) return;
    if (h === 'hint') {
      const path = solve(game, ctx, 25000);
      const m = path?.[0] ?? legalMoves(game, ctx)[0];
      if (!m) return flash('No moves from here. Try Undo or Shuffle.');
      if (!spend('hint')) return;
      setHint(m.t === 'draw' ? { draw: true } : { src: m.from, n: m.n, to: m.to });
      if (!path) flash('No sure way through from here; this is the best guess.');
      window.setTimeout(() => setHint(null), 4000);
      return;
    }
    if (h === 'shuffle') {
      const hidden = game.hidden.reduce((a, b) => a + b, 0) + game.stock.length;
      if (hidden < 2) return flash('No face-down cards to shuffle');
      if (!spend('shuffle')) return;
      const next = clone(game);
      shuffleHidden(next, Date.now() & 0xffffff);
      setHistory((x) => [...x, game]);
      setGame(next);
      flash('Face-down cards shuffled');
      return;
    }
    if (h === 'wild') {
      if (game.wild >= 0) return flash('The wild column is already out');
      if (!spend('wild')) return;
      const next = clone(game);
      addWild(next);
      setHistory((x) => [...x, game]);
      setGame(next);
      flash('A wild column: it takes any card');
    }
  };

  // Test hook for the browser checks.
  useEffect(() => {
    if (!(window as unknown as { __VAYIKRA_TEST__?: boolean }).__VAYIKRA_TEST__) return;
    Object.assign(window, {
      __wm: { game, level, ctx, end, sheet, doMove, closeSheet, solve: () => solve(game, ctx, 60000) },
    });
  });

  // ───────────── Layout

  const cols = game.cols.length;
  const pad = 14;
  const gap = Math.max(6, Math.min(12, box.w * 0.02));
  const width = Math.min(box.w, 620);
  const cardW = Math.min(92, (width - pad * 2 - gap * (cols - 1)) / cols);
  const cardH = cardW * 1.32;
  const hasPile = level.stock.length > 0;
  const topCount = level.slots + (hasPile ? 2 : 0);
  const topW = Math.min(cardW, (width - pad * 2 - gap * (topCount - 1) - 10) / topCount);
  const topH = topW * 1.32;
  const barH = 64;
  const helperH = 78;
  const tableTop = barH + topH + 34;
  const avail = box.h - tableTop - helperH - 12;
  let downOff = cardH * 0.13;
  let upOff = cardH * 0.3;
  const need = Math.max(
    ...game.cols.map((c, i) => game.hidden[i] * downOff + Math.max(0, c.length - game.hidden[i] - 1) * upOff + cardH),
  );
  if (need > avail) {
    const k = Math.max(0.45, (avail - cardH) / (need - cardH));
    downOff *= k;
    upOff *= Math.max(0.62, k);
  }
  const wordFs = cardW * 0.2;

  const textOf = (c: Card) => (c.w < 0 ? level.cats[c.c].name : level.cats[c.c].words[c.w].word);

  const isHintSrc = (src: Src, idx: number, len: number) =>
    hint && !('draw' in hint) && srcEq(hint.src, src) && (src.k === 'waste' || idx >= len - hint.n);
  const isHintDst = (to: Dst) =>
    hint && !('draw' in hint) && hint.to.k === to.k && hint.to.i === to.i;

  const faceStyle = (w: number): CSSProperties => ({ width: w, height: w * 1.32 });

  const renderFace = (id: number, w: number, extra = '') => {
    const card = ctx.cards[id];
    const text = textOf(card);
    const isCat = card.w < 0;
    return (
      <div
        className={`${s.card} ${isCat ? s.catCard : s.wordCard} ${landed.includes(id) && !reduced ? s.landed : ''} ${extra}`}
        style={{ ...faceStyle(w), ['--fs' as string]: `${fitSize(text, w - 14, isCat ? w * 0.15 : wordFs)}px` }}
      >
        {isCat && <span className={s.catTag}>Category</span>}
        <span className={s.cardText}>{text}</span>
        {isCat && <span className={s.catCount}>{level.cats[card.c].words.length} words</span>}
      </div>
    );
  };

  const dragging = drag?.moved ? drag : null;
  const dragIds = dragging ? dragging.ids : [];

  const groupsLeft = game.done.filter((d) => !d).length;

  return (
    <div ref={rootRef} className={s.root}>
      <div className={s.table} style={{ width }}>
        {/* Top bar */}
        <div className={s.bar}>
          <button className={s.iconBtn} onClick={() => navigate(EXIT)} aria-label="Leave the level">
            <Icon name="close" size={18} />
          </button>
          <div className={s.barMid}>
            <span className={s.levelName}>Level {n}</span>
            <span className={s.groups}>
              {level.cats.length - groupsLeft} of {level.cats.length} groups
            </span>
          </div>
          <button className={s.iconBtn} onClick={() => setVolumeOpen((o) => !o)} aria-label="Music volume" aria-expanded={volumeOpen}>
            <Icon name="note" size={18} />
          </button>
          <div className={`${s.moves} ${game.movesLeft <= 5 ? s.movesLow : ''}`} aria-label={`${game.movesLeft} moves left`}>
            <span className={s.movesNum}>{game.movesLeft}</span>
            <span className={s.movesLabel}>moves</span>
          </div>
          {volumeOpen && (
            <div className={s.volumePop}>
              <VolumeSliders voices={false} />
            </div>
          )}
        </div>

        {/* Slots, draw pile, waste */}
        <div className={s.topRow} style={{ gap, paddingInline: pad, height: topH + 22, justifyContent: hasPile ? undefined : 'center' }}>
          {game.slots.map((slot, i) => {
            const cat = slot ? level.cats[slot.c] : null;
            return (
              <div
                key={i}
                data-drop={`slot:${i}`}
                className={`${s.slot} ${slot ? s.slotOn : ''} ${isHintDst({ k: 'slot', i }) ? s.hintDst : ''}`}
                style={faceStyle(topW)}
              >
                {cat && slot ? (
                  <>
                    <span className={s.slotName} style={{ ['--fs' as string]: `${fitSize(cat.name, topW * 0.88, topW * 0.15)}px` }}>
                      {cat.name}
                    </span>
                    <span className={s.slotCount}>
                      {slot.n}/{cat.words.length}
                    </span>
                    <span className={s.slotBar}>
                      <span style={{ width: `${(slot.n / cat.words.length) * 100}%` }} />
                    </span>
                  </>
                ) : (
                  <span className={s.slotEmpty}>Category slot</span>
                )}
              </div>
            );
          })}
          {burst !== null && !reduced && <div className={s.burst}>{level.cats[burst].name}</div>}
          {hasPile && <span className={s.topSpacer} />}
          {hasPile && (
          <button
            className={`${s.stock} ${hint && 'draw' in hint ? s.hintSrc : ''}`}
            style={faceStyle(topW)}
            onClick={() => doMove({ t: 'draw' })}
            disabled={!game.stock.length && !game.waste.length}
            aria-label={game.stock.length ? `Draw a card, ${game.stock.length} left` : 'Turn the pile over'}
          >
            {game.stock.length ? (
              <>
                <span className={s.back} />
                <span className={s.stockCount}>{game.stock.length}</span>
              </>
            ) : (
              <span className={s.recycle}>
                <Icon name="replay" size={18} />
              </span>
            )}
          </button>
          )}
          {hasPile && (
          <div className={s.waste} style={faceStyle(topW)}>
            {game.waste.length > 1 && <div className={s.wasteUnder}>{renderFace(game.waste[game.waste.length - 2], topW)}</div>}
            {game.waste.length > 0 && (
              <div
                className={`${s.grab} ${shake === 'waste' ? s.shake : ''} ${isHintSrc({ k: 'waste' }, 0, 1) ? s.hintSrc : ''}`}
                style={{ opacity: dragIds.includes(game.waste[game.waste.length - 1]) ? 0.25 : 1 }}
                onPointerDown={(e) => onCardDown(e, { k: 'waste' }, 1, [game.waste[game.waste.length - 1]])}
              >
                {renderFace(game.waste[game.waste.length - 1], topW)}
              </div>
            )}
          </div>
          )}
        </div>

        {/* Columns */}
        <div className={s.cols} style={{ gap, paddingInline: pad, top: tableTop, bottom: helperH + 8 }}>
          {game.cols.map((col, ci) => {
            const run = runLen(game, ctx, ci);
            let y = 0;
            const isWild = ci === game.wild;
            return (
              <div
                key={isWild ? 'wild' : ci}
                data-drop={`col:${ci}`}
                className={`${s.col} ${isWild ? s.wildCol : ''} ${isHintDst({ k: 'col', i: ci }) ? s.hintDst : ''} ${shake === `c${ci}` ? s.shake : ''}`}
                style={{ width: cardW }}
              >
                <div className={s.colBase} style={faceStyle(cardW)}>
                  {isWild ? 'Wild' : ''}
                </div>
                {col.map((id, j) => {
                  const down = j < game.hidden[ci];
                  const top = y;
                  y += down ? downOff : upOff;
                  const movable = !down && j >= col.length - run;
                  const count = col.length - j;
                  return (
                    <div
                      key={id}
                      data-card={id}
                      className={`${s.place} ${movable ? s.grab : ''} ${isHintSrc({ k: 'col', i: ci }, j, col.length) ? s.hintSrc : ''}`}
                      style={{ top, zIndex: j, opacity: dragIds.includes(id) ? 0.25 : 1 }}
                      onPointerDown={movable ? (e) => onCardDown(e, { k: 'col', i: ci }, count, col.slice(j)) : undefined}
                    >
                      {down ? <div className={`${s.card} ${s.back}`} style={faceStyle(cardW)} /> : renderFace(id, cardW)}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        {/* Helpers */}
        <div className={s.helpers} style={{ height: helperH }}>
          {HELPERS.map((h) => {
            const locked = n < UNLOCK[h];
            return (
              <button key={h} className={`${s.helper} ${locked ? s.helperLocked : ''}`} onClick={() => tapHelper(h)}>
                <span className={s.helperIcon}>{locked ? <Icon name="lock" size={16} /> : <HelperGlyph h={h} />}</span>
                <span className={s.helperName}>{HELPER_LABEL[h]}</span>
                {!locked && <span className={`${s.helperCount} ${inv[h] ? '' : s.helperNone}`}>{inv[h]}</span>}
              </button>
            );
          })}
        </div>
      </div>

      {/* The run being dragged */}
      {dragging && (
        <div className={s.ghost} style={{ left: dragging.x - dragging.dx - dragging.ox, top: dragging.y - dragging.dy - dragging.oy }}>
          {dragging.ids.map((id, j) => (
            <div key={id} className={s.ghostCard} style={{ top: j * upOff }}>
              {renderFace(id, dragging.src.k === 'waste' ? topW : cardW)}
            </div>
          ))}
        </div>
      )}

      {toast && <div className={s.toast}>{toast}</div>}

      {/* A category completed: its words and verses */}
      {sheet !== null && (
        <div className={s.scrim} onClick={closeSheet}>
          <div className={s.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`${level.cats[sheet].name} complete`}>
            <span className={s.sheetKicker}>Group complete</span>
            <h2 className={s.sheetTitle}>{level.cats[sheet].name}</h2>
            <ul className={s.verseList}>
              {level.cats[sheet].words.map((w) => {
                const open = openVerse === w.word;
                return (
                  <li key={w.word}>
                    <button data-verse={w.ref} className={`${s.verseRow} ${open ? s.verseOpen : ''}`} onClick={() => setOpenVerse(open ? null : w.word)}>
                      <span className={s.verseWord}>{w.word}</span>
                      <span className={s.verseRef}>{w.ref}</span>
                    </button>
                    {open && <p className={s.verseText}>{VERSES[w.ref]}</p>}
                  </li>
                );
              })}
            </ul>
            <p className={s.sheetNote}>Tap a word for its verse (NKJV).</p>
            <button className={s.primary} onClick={closeSheet}>
              Continue
            </button>
          </div>
        </div>
      )}

      {/* What a helper does (locked or used up) */}
      {helpInfo && (
        <div className={s.scrim} onClick={() => setHelpInfo(null)}>
          <div className={s.sheet} onClick={(e) => e.stopPropagation()}>
            <span className={s.sheetKicker}>{n < UNLOCK[helpInfo] ? `Opens at level ${UNLOCK[helpInfo]}` : 'None left'}</span>
            <h2 className={s.sheetTitle}>{HELPER_LABEL[helpInfo]}</h2>
            <p className={s.sheetText}>{HELPER_TEXT[helpInfo]}</p>
            <p className={s.sheetNote}>You earn helpers by finishing levels: one for each of the first two, then one for every third.</p>
            <button className={s.primary} onClick={() => setHelpInfo(null)}>
              Back to the table
            </button>
          </div>
        </div>
      )}

      {/* End of the level */}
      {end && (
        <div className={s.scrim}>
          <div className={s.sheet} role="dialog">
            {end.kind === 'won' ? (
              <>
                <span className={s.sheetKicker}>Level {n} complete</span>
                <h2 className={s.sheetTitle}>Every name in its place</h2>
                <p className={s.sheetText}>
                  {game.movesLeft} {game.movesLeft === 1 ? 'move' : 'moves'} to spare.
                </p>
                <div className={s.groupsDone}>
                  {level.cats.map((c) => (
                    <span key={c.id}>{c.name}</span>
                  ))}
                </div>
                {end.rewards.length > 0 && (
                  <div className={s.reward}>
                    {end.rewards.map((h, i) => (
                      <span key={i}>
                        <HelperGlyph h={h} /> {UNLOCK[h] === n + 1 ? `${HELPER_LABEL[h]} unlocked, with one to use` : `A free ${HELPER_LABEL[h]}`}
                      </span>
                    ))}
                  </div>
                )}
                {n < LEVELS.length ? (
                  <button
                    className={s.primary}
                    onClick={() => {
                      // Out on this level's first family, in on the next level's.
                      const next = prepareLevel(n + 1);
                      void irisGo(`/games/word-match/play/${n + 1}`, WM_GROUP_SHAPE[firstGroup(level)] ?? 'book', WM_GROUP_SHAPE[firstGroup(next)] ?? 'jar', {
                        color: '#17505c',
                        sound: 'cards',
                        game: 'word-match',
                      });
                    }}
                  >
                    Level {n + 1} <Icon name="arrow" size={16} />
                  </button>
                ) : (
                  <p className={s.sheetText}>That was the last level. Every group in the land, sorted.</p>
                )}
                <button className={s.secondary} onClick={() => navigate(EXIT)}>
                  All levels
                </button>
              </>
            ) : (
              <>
                <span className={s.sheetKicker}>Level {n}</span>
                <h2 className={s.sheetTitle}>{end.kind === 'out' ? 'Out of moves' : 'No moves left'}</h2>
                <p className={s.sheetText}>
                  {end.kind === 'out'
                    ? 'The moves for this level are used up.'
                    : 'Nothing on the table can move. An Undo or a Shuffle may open it again.'}
                </p>
                {n >= UNLOCK.undo && inv.undo > 0 && history.length > 0 && (
                  <button className={s.secondary} onClick={() => tapHelper('undo')}>
                    Undo the last move ({inv.undo} left)
                  </button>
                )}
                {end.kind === 'stuck' && n >= UNLOCK.shuffle && inv.shuffle > 0 && (
                  <button
                    className={s.secondary}
                    onClick={() => {
                      setEnd(null);
                      window.setTimeout(() => tapHelper('shuffle'), 0);
                    }}
                  >
                    Shuffle ({inv.shuffle} left)
                  </button>
                )}
                <button
                  className={s.primary}
                  onClick={() => {
                    setGame(initial(level));
                    setHistory([]);
                    setEnd(null);
                    startRun();
                  }}
                >
                  Try again <Icon name="replay" size={16} />
                </button>
                <button className={s.secondary} onClick={() => navigate(EXIT)}>
                  All levels
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function HelperGlyph({ h }: { h: Helper }) {
  const p = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  if (h === 'undo')
    return (
      <svg {...p} aria-hidden>
        <path d="M9 14 4 9l5-5" />
        <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
      </svg>
    );
  if (h === 'hint')
    return (
      <svg {...p} aria-hidden>
        <path d="M9 18h6M10 21h4" />
        <path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z" />
      </svg>
    );
  if (h === 'shuffle')
    return (
      <svg {...p} aria-hidden>
        <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
      </svg>
    );
  return (
    <svg {...p} aria-hidden>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="m12 8 1.2 2.6 2.8.3-2.1 1.9.6 2.8-2.5-1.4-2.5 1.4.6-2.8-2.1-1.9 2.8-.3Z" />
    </svg>
  );
}
