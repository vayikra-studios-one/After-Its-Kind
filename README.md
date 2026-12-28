# After Its Kind: Word Match

A Vayikra Studios game, played in the VAYIKRa app (app.vayikramedia.com and the phone apps), or on its own at https://vayikra-studios-one.github.io/After-Its-Kind/.

A solitaire-style word game: sort the people, places, creatures, plants, things and teachings of the Bible into their groups before the moves run out. Sixty levels; every word is in the NKJV, with the verse it comes from.

## Running it

    npm install
    npm run dev        # play it locally
    npm test           # checks
    npm run build      # the site, in dist/

Every push to `main` is tested and published to GitHub Pages by `.github/workflows/pages.yml`.

## In the VAYIKRa app

The app opens this game full screen and keeps the player's progress with their account. They talk through `src/vayikraBridge.ts` (see the app's `docs/studio-games.md`):

- Everything the game saves is in localStorage under keys starting `after-its-kind:`, which the bridge sends to the app; progress from another device comes back the same way.
- The game reports its level count and the levels completed, for Profile → Game record.
- "Back to the games" asks the app to close the game; game events go to the app's analytics; people and places open in the app.
- Players who played when the game was still part of the app (before December 2026) get their progress handed over the first time they open it.

## Content

- Word groups: `src/content/games/wordMatch/bank.ts` (each word with its NKJV verse in `verses.json`).
- The sixty layouts: `src/content/games/wordMatch/levels.json`, built and solved by the VAYIKRa app's `scripts/word-match/build-levels.ts`.

Scripture taken from the New King James Version®. Copyright © 1982 by Thomas Nelson. Used by permission. All rights reserved.
