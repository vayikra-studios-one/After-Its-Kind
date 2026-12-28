import { useMemo, useState, type MouseEvent } from 'react';
import { SCRIPTURE_NOTICE } from '../../../content/games/davidVsSaul';
import { getGame } from '../../../content/repository';
import { Icon } from '../../../design/components/Icon';
import { Link, navigate } from '../../../lib/router';
import { allLevelsOpen, canPlayWordLevel, getWordMatch, useStore } from '../../../lib/store';
import { useReducedMotion } from '../../../lib/useReducedMotion';
import { LEVELS, firstGroup, prepareLevel } from './levels';
import { WM_GROUP_SHAPE, irisGo } from '../shared/iris';
import { WordMatchTutorial } from './WordMatchTutorial';
import ps from './WordMatch.module.css';
import s from './WordMatchOverview.module.css';
import { SaveButton } from '../../../design/components/SaveButton';
import { ShareButton } from '../../../design/components/ShareButton';

const SEEN_KEY = 'after-its-kind:tutorial';
const EXIT = '/games';

const seen = () => {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
};
const markSeen = () => {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    /* storage is optional */
  }
};

/**
 * After Its Kind. The first time it is opened a short tutorial plays (four steps, acted out
 * with the game's own cards); after that it opens on the game's own screen: the title over a
 * table of drifting cards, "Continue" and "Choose your level" (the sixty tables, in cyan), and "How to play" to see the tutorial again.
 */
export function WordMatchOverview() {
  const [mode, setMode] = useState<'tutorial' | 'home'>(() => (seen() ? 'home' : 'tutorial'));
  if (mode === 'tutorial')
    return (
      <WordMatchTutorial
        onDone={() => {
          markSeen();
          setMode('home');
        }}
      />
    );
  return <Home onTutorial={() => setMode('tutorial')} />;
}

/** Cards drifting slowly over the table behind the words: some face up with words of the Bible, some face down. */
function Drift() {
  const reduced = useReducedMotion();
  const cards = useMemo(() => {
    const words: { t: string; cat: boolean }[] = [];
    for (const l of [LEVELS[0], LEVELS[9], LEVELS[24], LEVELS[41], LEVELS[58]]) {
      if (!l) continue;
      words.push({ t: l.cats[0].name, cat: true }, { t: l.cats[1]?.words[0]?.word ?? l.cats[0].words[1].word, cat: false });
    }
    // Places down the right and along the foot, clear of the title at the top left
    const spots = [
      [62, 6, -12], [80, 14, 9], [70, 34, -4], [88, 42, 14], [58, 56, 7],
      [78, 66, -10], [6, 86, 11], [26, 90, -7], [50, 86, 5], [92, 82, -14], [44, 72, 16], [66, 80, -15],
    ];
    return spots.map(([x, y, r], i) => ({ x, y, r, back: i % 3 === 1, ...(words[i % words.length] ?? { t: '', cat: false }), d: 9 + (i % 5) * 1.7, delay: -i * 1.3 }));
  }, []);
  return (
    <div className={`${s.drift} ${reduced ? s.still : ''}`} aria-hidden>
      {cards.map((c, i) => (
        <div
          key={i}
          className={`${ps.card} ${c.back ? ps.back : c.cat ? ps.catCard : ps.wordCard} ${s.driftCard}`}
          style={{ left: `${c.x}%`, top: `${c.y}%`, ['--r' as string]: `${c.r}deg`, animationDuration: `${c.d}s`, animationDelay: `${c.delay}s` }}
        >
          {!c.back && <span className={`${ps.cardText} ${s.driftText}`}>{c.t}</span>}
        </div>
      ))}
    </div>
  );
}

/** Into a level behind the transition: the chosen card lights up, the table closes on an open book and opens on the level's first family. */
function enterLevel(e: MouseEvent<HTMLAnchorElement>, n: number) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  e.currentTarget.classList.add(s.lit);
  const l = prepareLevel(n);
  void irisGo(`/games/word-match/play/${n}`, 'book', WM_GROUP_SHAPE[firstGroup(l)] ?? 'jar', { color: '#17505c', sound: 'cards', game: 'word-match' });
}

function Home({ onTutorial }: { onTutorial: () => void }) {
  const game = getGame('word-match')!;
  const progress = useStore(getWordMatch);
  useStore(allLevelsOpen); // administrators: every level open
  const next = LEVELS.find((l) => progress.done[l.n] === undefined)?.n ?? LEVELS.length;
  const doneCount = Object.keys(progress.done).length;
  const [open, setOpen] = useState(false);
  return (
    <div className={s.screen}>
      <div className={s.table} aria-hidden />
      <Drift />
      <div className={s.shade} />
      <div className={s.scroll}>
        <div className={s.first}>
          <div className={s.bar}>
            <button className={s.iconBtn} onClick={() => navigate(EXIT)} aria-label="Back to games">
              <Icon name="close" size={18} />
            </button>
            <div className={s.barRight}>
              <SaveButton content={{ type: 'game', id: 'word-match' }} variant="onDark" />
              <ShareButton title="After Its Kind" path="/games/word-match" text="Play After Its Kind, the word game in the VAYIKRa app" variant="onDark" iconOnly />
              <button className={s.storyBtn} onClick={onTutorial}>
                <Icon name="replay" size={16} /> How to Play
              </button>
            </div>
          </div>

          <header className={s.hero}>
            <span className="eyebrow">Game 02</span>
            <h1 className={s.title}>
              {game.title}
              <em>{game.kicker}</em>
            </h1>
            <p className={s.lead}>Sort the people, places, creatures and things of the Bible into their groups before the moves run out.</p>
            <div className={s.actions}>
              <span className={`eyebrow ${s.progress}`}>
                {doneCount} of {LEVELS.length} levels
              </span>
              <Link to={`/games/word-match/play/${next}`} className={s.levelBtn} onClick={(e) => enterLevel(e, next)}>
                {doneCount ? `Continue: level ${next}` : 'Begin at level 1'} <Icon name="arrow" size={16} />
              </Link>
              <button className={`${s.levelBtn} ${s.chooseBtn} ${open ? s.levelBtnOn : ''}`} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
                Choose Your Level <Icon name="arrow" size={16} />
              </button>
            </div>
          </header>

          {open && (
            <section className={s.levels}>
              <div className={s.levelsHead}>
                <span className="eyebrow">Sixty tables</span>
                <h2 className={s.levelsTitle}>Choose Your Level</h2>
              </div>
              <ol className={s.grid}>
                {LEVELS.map((l) => {
                  const done = progress.done[l.n] !== undefined;
                  const playable = l.n <= next || canPlayWordLevel(l.n);
                  const label = `Level ${l.n}: ${l.cats.length} groups`;
                  return (
                    <li key={l.n}>
                      {playable ? (
                        <Link
                          to={`/games/word-match/play/${l.n}`}
                          className={`${ps.card} ${l.n === next ? ps.catCard : ps.wordCard} ${s.cell} ${done ? s.cellDone : ''}`}
                          aria-label={label}
                          onClick={(e) => enterLevel(e, l.n)}
                        >
                          <span className={s.cellNum}>{l.n}</span>
                          <span className={s.cellCats}>{l.cats.length} groups</span>
                          {done && <span className={s.cellTick}>✓</span>}
                        </Link>
                      ) : (
                        <span className={`${ps.card} ${ps.back} ${s.cell} ${s.cellLocked}`} aria-label={`${label}, locked`}>
                          <span className={s.cellNum}>{l.n}</span>
                          <Icon name="lock" size={12} />
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>

            </section>
          )}

          <footer className={s.footer}>
            <p className={s.notice}>Every word is in the Bible, and each is shown with the verse it comes from. {SCRIPTURE_NOTICE}</p>
          </footer>
        </div>
      </div>
    </div>
  );
}
