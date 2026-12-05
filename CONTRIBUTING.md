# Contributing

Thanks for wanting to help! A few notes so your change lands smoothly.

## Running it

```
npm install
npm start        # the widget, from source
npm test         # unit tests (node:test)
npm run test:ui  # the real UI in headless Edge, demo library (needs Edge, run from Git Bash)
```

## Where things are

All app code lives in `src/`, tests in `test/`.

| File | What it does |
|---|---|
| `main.js` | the Electron main process: windows, settings, data refresh, hotkeys, updates |
| `renderer.js`, `index.html`, `style.css` | the widget: GAME and DEV columns |
| `play.js`, `play.css`, `big.*` | the PLAY launcher and its full-screen window |
| `settings-ui.js`, `settings.css` | settings panel and the first-run setup |
| `playtimer.js`, `toast.*` | break, water and stretch reminders shown over the game |
| `placement.js` | where the widget sits, across monitors |
| `i18n.js` | every UI string, English and Russian |
| `sources.js`, `devsources.js` | news feeds and other data sources |
| `steamenv.js`, `steamlib.js`, `steamstate.js` | reading Steam's files (never writing them) |

## Ground rules

- **Steam files are read-only.** Nothing in MoreDesk may write to the Steam folder.
- **New UI text goes into `i18n.js` in both languages.** A test fails if the two dictionaries differ.
  If you don't speak Russian, add an English string in both and say so in the PR; someone will translate it.
- **A new news source** goes into `FEEDS` in `sources.js` or `devsources.js` with its language
  (`en`, `ru` or `any`). Sources are on by default only for users whose interface language matches.
- Add or update a test for the behavior you change. `npm test` must stay green.
- No telemetry, no tracking, no network calls beyond the sources the user can see.

## Releasing (maintainers)

Bump `version` in `package.json`, commit, then push a tag `vX.Y.Z`. The Release workflow builds the
installer and the portable exe and attaches them to a draft release. Publish the draft and installed
copies update themselves.
