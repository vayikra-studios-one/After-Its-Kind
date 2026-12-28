/**
 * After Its Kind: Word Match — a Vayikra Studios game. Played inside the VAYIKRa app (which keeps
 * the player's progress with their account through vayikraBridge.ts), or on its own at
 * vayikra-studios-one.github.io/After-Its-Kind/.
 *
 * Screens (hash routes, as when the game was part of the app):
 *   #/games/word-match             the game's home: Continue, the sixty tables, How to Play
 *   #/games/word-match/play/<n>    a level
 *   #/games                           leave: back to the app's Games page (inside the app)
 */
import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans/300.css';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-sans/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './design/global.css';
import { navigate, useRoute } from './lib/router';
import { WordMatchOverview } from './features/games/word-match/WordMatchOverview';
import { WordMatchPlay } from './features/games/word-match/WordMatchPlay';
import { closeGame, embedded, startVayikraBridge } from './vayikraBridge';
import { PREFIX, completedLevels } from './lib/store';
import { LEVELS } from './features/games/word-match/levels';

const HOME = '/games/word-match';

if (embedded()) document.documentElement.classList.add('in-vayikra');
startVayikraBridge({ prefix: PREFIX, total: LEVELS.length, completed: completedLevels });

function Game() {
  const { path, segments } = useRoute();
  const leaving = path === '/games' || path === '/';
  useEffect(() => {
    if (!leaving) return;
    // "Back to the games": inside the app, the app takes over; on its own, the game's home.
    if (path === '/games' && closeGame()) {
      window.history.replaceState(null, '', `#${HOME}`);
      return;
    }
    navigate(HOME);
  }, [leaving, path]);
  if (leaving) return null;
  if (segments[0] === 'games' && segments[1] === 'word-match' && segments[2] === 'play') return <WordMatchPlay levelNumber={Number(segments[3]) || 1} />;
  return <WordMatchOverview />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Game />
  </StrictMode>,
);
