import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { readPassage, stopReading } from '../../../design/components/ReadAloud';
import { Icon } from '../../../design/components/Icon';
import { useReducedMotion } from '../../../lib/useReducedMotion';
import { HELPER_LABEL } from './rewards';
import { STEPS, stepSpoken } from './tutorialSteps';
import { HelperGlyph } from './WordMatchPlay';
import ps from './WordMatch.module.css';
import s from './WordMatchOverview.module.css';

/**
 * How to Play, for a first-time player: four short steps, each acted out on a little table with
 * the game's own cards and read aloud by the narrator (the voice of the David and Saul
 * questions). A finger presses a card and drags it where it goes; the card stays there, and the
 * face-down card it uncovered turns over. Next / Back / Skip, "Watch again", and the sound can
 * be turned off; it ends on "Start playing".
 */

type Kind = 'cat' | 'word' | 'back';

/** A card on the little table: a category, a word, or a face-down back. */
function Card({ kind, text, count, className, style }: { kind: Kind; text?: string; count?: ReactNode; className?: string; style?: CSSProperties }) {
  const cls = kind === 'back' ? ps.back : kind === 'cat' ? ps.catCard : ps.wordCard;
  return (
    <div className={`${ps.card} ${cls} ${s.tCard} ${className ?? ''}`} style={style}>
      {kind !== 'back' && <span className={`${ps.cardText} ${s.tText}`}>{text}</span>}
      {kind === 'cat' && <span className={s.tCount}>{count ?? '3 words'}</span>}
    </div>
  );
}

/** Where things stand on the little table, in container units. */
const at = (x: number, y: number): CSSProperties => ({ left: `${x}cqi`, top: `${y}cqi` });

/**
 * A card dragged from (x, y) by (dx, dy), starting `t` seconds in: a finger presses it, carries
 * it across, and lets go. It stays where it is put.
 */
function Dragged({ x, y, dx, dy, t, kind, text }: { x: number; y: number; dx: number; dy: number; t: number; kind: Kind; text: string }) {
  const v = { '--dx': `${dx}cqi`, '--dy': `${dy}cqi`, '--t': `${t}s` } as CSSProperties;
  return (
    <>
      <Card kind={kind} text={text} className={s.dragged} style={{ ...at(x, y), ...v }} />
      <span className={s.finger} style={{ ...at(x + 9.5, y + 14), ...v }} />
    </>
  );
}

/** A face-down card that turns over to show its word at `t` seconds. */
function Flip({ x, y, t, kind = 'word', text }: { x: number; y: number; t: number; kind?: Kind; text: string }) {
  return (
    <div className={s.flip} style={{ ...at(x, y), '--t': `${t}s` } as CSSProperties}>
      <div className={s.flipInner}>
        <Card kind="back" className={s.flipBack} />
        <Card kind={kind} text={text} className={s.flipFace} />
      </div>
    </div>
  );
}

/** A category card's count as words go into it: each value shows from its time until the next. */
const Count = ({ steps }: { steps: [string, number][] }) => (
  <>
    {steps.map(([v, at], i) => (
      <span key={v} className={s.cStep} style={{ '--t': `${at}s`, '--u': `${steps[i + 1]?.[1] ?? 999}s` } as CSSProperties}>
        {v}
      </span>
    ))}
  </>
);

/**
 * Cards that go into the category card together: carried by (dx, dy) from `t` seconds (a
 * fingertip pressing at the run's top card, at (fx, fy)), then sinking into it and gone.
 */
function Run({ dx, dy, t, fx, fy, ox, oy, children }: { dx: number; dy: number; t: number; fx: number; fy: number; ox: number; oy: number; children: ReactNode }) {
  const v = { '--dx': `${dx}cqi`, '--dy': `${dy}cqi`, '--t': `${t}s` } as CSSProperties;
  return (
    <>
      <div className={s.run} style={{ ...v, transformOrigin: `${ox}cqi ${oy}cqi` }}>
        {children}
      </div>
      <span className={s.finger} style={{ ...at(fx, fy), ...v }} />
    </>
  );
}

/** A word that sinks into the category card at `t` seconds (it is already there). */
const Sink = ({ t, ox, oy, children }: { t: number; ox: number; oy: number; children: ReactNode }) => (
  <div className={s.sink} style={{ '--t': `${t}s`, transformOrigin: `${ox}cqi ${oy}cqi` } as CSSProperties}>
    {children}
  </div>
);

/** Something that appears at `t` seconds and stays. */
const Later = ({ t, className, style, children }: { t: number; className?: string; style?: CSSProperties; children: ReactNode }) => (
  <span className={`${s.later} ${className ?? ''}`} style={{ ...style, '--t': `${t}s` } as CSSProperties}>
    {children}
  </span>
);

const Slots = () => (
  <>
    <div className={s.tSlot} style={at(6, 4)}>
      <span>Slot</span>
    </div>
    <div className={s.tSlot} style={at(29, 4)}>
      <span>Slot</span>
    </div>
  </>
);

function Stage({ step }: { step: (typeof STEPS)[number]['key'] }) {
  if (step === 'open')
    return (
      <div className={s.stage}>
        <Slots />
        {/* Column 1: the category card on top of a face-down card, which turns over once uncovered */}
        <Flip x={6} y={40} t={2.3} text="Frogs" />
        <Dragged x={6} y={44} dx={0} dy={-40} t={0.9} kind="cat" text="Metals" />
        <Card kind="back" style={at(29, 40)} />
        <Card kind="word" text="Silver" style={at(29, 44)} />
        <Card kind="word" text="Gold" style={at(52, 44)} />
        <Card kind="back" style={at(75, 40)} />
        <Card kind="word" text="Locusts" style={at(75, 44)} />
      </div>
    );
  if (step === 'sort')
    return (
      <div className={s.stage}>
        <Slots />
        <Card kind="cat" text="Metals" style={at(6, 4)} count={<Count steps={[['0 / 3', 0], ['2 / 3', 4.75]]} />} />
        <Card kind="word" text="Frogs" style={at(6, 44)} />
        {/* Gold goes onto Silver, and Bronze turns over where Gold was */}
        <Flip x={29} y={40} t={4.8} text="Darkness" />
        <Flip x={52} y={40} t={2.2} text="Bronze" />
        {/* Then Silver and Gold go together into Metals and are gone; Darkness turns over */}
        <Run dx={-23} dy={-40} t={3.3} fx={38.5} fy={50} ox={38.5} oy={59}>
          <Card kind="word" text="Silver" style={at(29, 44)} />
          <Dragged x={52} y={44} dx={-23} dy={5} t={0.9} kind="word" text="Gold" />
        </Run>
        <Card kind="word" text="Locusts" style={at(75, 44)} />
      </div>
    );
  if (step === 'clear')
    return (
      <div className={s.stage}>
        <Slots />
        {/* Under Bronze: drawn first so Bronze lies on top of it */}
        <Flip x={52} y={40} t={2.3} text="Frogs" />
        <div className={s.leave}>
          <Card kind="cat" text="Metals" style={at(6, 4)} count={<Count steps={[['2 / 3', 0], ['3 / 3', 2.35]]} />} />
        </div>
        <Sink t={2.1} ox={15.5} oy={16.5}>
          <Dragged x={52} y={44} dx={-46} dy={-40} t={0.9} kind="word" text="Bronze" />
        </Sink>
        <Card kind="word" text="Darkness" style={at(29, 44)} />
        <Card kind="word" text="Locusts" style={at(75, 44)} />
        <Later t={3.6} className={s.tVerse} style={at(24, 8)}>
          Metals: silver, bronze, gold <em>Numbers 31:22</em>
        </Later>
      </div>
    );
  return (
    <div className={s.stage}>
      <span className={s.tMoves} style={at(30, 6)}>
        <span className={s.aM1}>9</span>
        <span className={s.aM2}>8</span>
        <span className={s.aM3}>7</span>
        <em>moves left</em>
      </span>
      <ul className={s.tHelpers} style={at(4, 38)}>
        {(['undo', 'hint', 'shuffle', 'wild'] as const).map((h, i) => (
          <li key={h} className={s.aHelper} style={{ animationDelay: `${i * 0.6}s` }}>
            <HelperGlyph h={h} />
            <span>{HELPER_LABEL[h]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const SOUND_KEY = 'after-its-kind:tutorialSound';

export function WordMatchTutorial({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0);
  const [run, setRun] = useState(0);
  const [sound, setSound] = useState(() => {
    try {
      return localStorage.getItem(SOUND_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const reduced = useReducedMotion();
  const step = STEPS[i];
  const last = i === STEPS.length - 1;
  // The narrator reads each step as it comes up (and again on "Watch again")
  useEffect(() => {
    if (sound) readPassage(stepSpoken(step));
    else stopReading();
  }, [step, run, sound]);
  useEffect(() => () => stopReading(), []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setI((v) => Math.min(STEPS.length - 1, v + 1));
      if (e.key === 'ArrowLeft') setI((v) => Math.max(0, v - 1));
      if (e.key === 'Escape') onDone();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onDone]);
  const toggleSound = () =>
    setSound((v) => {
      try {
        localStorage.setItem(SOUND_KEY, v ? '0' : '1');
      } catch {
        /* optional */
      }
      return !v;
    });
  return (
    <div className={`${s.screen} ${s.tutorial} ${reduced ? s.still : ''}`} role="dialog" aria-label="How to Play">
      <div className={s.bar}>
        <span className={`eyebrow ${s.tStepNo}`}>
          How to Play · {i + 1} of {STEPS.length}
        </span>
        <span className={s.tTop}>
          <button className={s.iconBtn} onClick={toggleSound} aria-pressed={sound} aria-label={sound ? 'Turn the narration off' : 'Turn the narration on'}>
            <Icon name={sound ? 'speaker' : 'stop'} size={16} />
          </button>
          <button className={s.skipBtn} onClick={onDone}>
            Skip
          </button>
        </span>
      </div>
      <div className={s.tBody}>
        <Stage step={step.key} key={`${step.key}-${run}`} />
        <button className={s.again} onClick={() => setRun((r) => r + 1)}>
          <Icon name="replay" size={14} /> Watch again
        </button>
        <div className={s.tCaption} key={step.key}>
          <h2>{step.title}</h2>
          <p>{step.text}</p>
        </div>
        <div className={s.tNav}>
          <span className={s.tDots} aria-hidden>
            {STEPS.map((x, j) => (
              <span key={x.key} className={j === i ? s.tDotOn : ''} />
            ))}
          </span>
          <span className={s.tButtons}>
            {i > 0 && (
              <button className={s.ghostBtn} onClick={() => setI(i - 1)}>
                Back
              </button>
            )}
            <button className={s.levelBtn} onClick={() => (last ? onDone() : setI(i + 1))}>
              {last ? 'Start playing' : 'Next'} <Icon name="arrow" size={16} />
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}
