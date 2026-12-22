<p align="center">
  <img src="build/icon.png" width="96" alt="MoreDesk icon">
</p>

<h1 align="center">MoreDesk</h1>

<p align="center">
  A glass strip of news and games for your second monitor.<br>
  Windows 10 / 11 · free · open source
</p>

<p align="center">
  <a href="../../releases/latest"><b>Download</b></a> ·
  <a href="README.ru.md">По-русски</a> ·
  <a href="#faq">FAQ</a>
</p>

![GAME mode](docs/screenshots/game.png)

MoreDesk sits on your desktop under all other windows, like a wallpaper that actually tells you something.
It has three modes, and you can switch any of them off.

**GAME**: gaming news from the sites you pick, the most wishlisted upcoming releases on Steam, today's deals
and patch notes for the games you've been playing. Prices come in your own currency.

**DEV**: tech and AI news, trending GitHub repos and new Hugging Face models, Show HN, fresh releases of
popular dev tools, and a "pet project idea of the day" for when you're bored.

![DEV mode](docs/screenshots/dev.png)

**PLAY**: a launcher for your Steam library. Recent games on a shelf, the trailer quietly playing in the
background, your Steam collections, search, and a roulette for when you can't decide what to play.
Press **Win+G** from anywhere and it opens full screen, controller-style: arrows, Enter, done.

![PLAY mode](docs/screenshots/play.png)

**Second screen.** Start a game and the widget becomes its scene: the art, how long you've been playing, and a
line of the evening where new achievements land as you unlock them. Rare ones arrive in gold, and the ones fewer than
2% of players have get a crown. Close the game and it rolls the credits and asks
where you stopped; next time it reminds you. Something that is always running, like a desktop companion? Mark it as
a background app in PLAY and it won't count as playing. The scene can be minimized, or turned off in settings.

**Reminders**, if you want them. Set a break timer (1–3 hours) and MoreDesk taps you on the shoulder
over the game when time's up, then every 10 minutes while you keep going. There are hourly nudges to drink
water and to get up and stretch, too. They only remind and never close anything.

![Reminders over a game](docs/screenshots/reminders.png)

## Install

1. Grab the latest release from the [Releases page](../../releases/latest):
   - `MoreDesk-Setup-x.y.z.exe`: installs for your user only (no admin rights), updates itself.
   - `MoreDesk-x.y.z-portable.exe`: a single file, nothing installed. Updates are manual.
2. Run it. Windows SmartScreen will probably say "Windows protected your PC", because the app isn't
   code-signed (a certificate costs more than this project earns). Click **More info → Run anyway**.
   If you'd rather not trust a random exe, [build it yourself](#build-from-source): it takes two commands.
3. A short setup walks you through language, Steam account, store region and which monitor to use.
   That's it. Everything can be changed later in settings (the sliders icon at the top right).

> [!IMPORTANT]
> **The only official downloads are on this repository's [Releases page](../../releases).**
> MoreDesk is open source, so anyone can repackage it, including people who add something nasty.
> **MoreDesk never asks for your Steam login, password or Steam Guard code.** If a "MoreDesk" does,
> it isn't this one: close it and change your Steam password.

## Using it

| To | Do this |
|---|---|
| Move the widget | drag it by the header |
| Resize | the corner at the bottom right |
| Stretch to the full monitor width | the ↔ button in the header |
| Switch modes | click GAME / DEV / PLAY in the header |
| Full-screen launcher | **Win+G** (or Ctrl+Alt+G, see settings) |
| Collapse to a thin bar | the — button |

Links open in your browser; Steam pages and games open in the Steam client.

![Settings](docs/screenshots/settings.png)

## Privacy

MoreDesk has no accounts, no analytics and no servers of its own.

- **Steam files are only read, never changed.** It reads your library, collections, playtime, achievements
  and download progress straight from the Steam folder on your disk. It doesn't need your Steam password or an API key.
- **Network requests** go only to public services, without any login: the news sites' RSS feeds, the Steam
  store and its image servers, GitHub, Hugging Face and Hacker News. For the patch notes, the IDs of the
  ~10 games you played last are sent to Steam's public news API (just the game IDs, nothing about you).
  While the second screen is on, the ID of the running game goes to Steam's public achievement statistics.
  News pictures load from the news sites themselves. The installer build also checks GitHub for updates.
- Settings, your "where did you stop" notes and a small cache live in `%APPDATA%\MoreDesk`. Delete the folder and it's like the first run.

## FAQ

**Win+G opened MoreDesk instead of the Xbox Game Bar.**
Yes, that's on purpose: Windows doesn't let normal apps register Win+G, so MoreDesk catches it with a
keyboard hook while it's running. If you use the Game Bar, switch the hotkey to Ctrl+Alt+G (or off) in
Settings → General.

**PLAY says it can't find Steam.**
Open Settings → Steam and press "Look again". MoreDesk looks in the registry and the usual install folders; if Steam lives on another drive, use "Choose folder…" and point it at the main Steam folder.
If you have several Steam accounts on this PC, pick yours there too.

**The news is in the wrong language / I want other sites.**
Settings → Sources. By default you get the sources in your interface language; tick any others.

**Prices are in the wrong currency.**
Settings → Steam → Store region.

**The widget covers my icons / sits on the wrong monitor.**
Settings → General → Monitor, then drag and resize it to taste. "Reset position" puts it back.

**Reminders don't show up over my game.**
Windows lets nothing draw over a game in *exclusive* fullscreen. Switch the game to borderless
("Fullscreen windowed") in its video settings and reminders will appear on top.

**How do I uninstall it?**
Installer: Windows Settings → Apps → MoreDesk. Portable: delete the exe. In both cases you can also delete
`%APPDATA%\MoreDesk`.

## Build from source

You need [Node.js](https://nodejs.org) 22 or newer.

```
git clone https://github.com/Wannabesesh/MoreDesk.git
cd MoreDesk
npm install
npm start
```

`npm test` runs the tests, `npm run dist` builds the installer and the portable exe into `dist/`.
The UI tests (`npm run test:ui`) drive the real interface in headless Edge with a demo library.

Found a bug or want a feature? [Open an issue](../../issues/new/choose). Pull requests are welcome, see
[CONTRIBUTING](CONTRIBUTING.md).

## Credits

Made by [Wannabesesh](https://github.com/Wannabesesh), co-written with
[Claude](https://claude.ai) (Anthropic) as a pair-programmer.

Game art and trailers belong to their publishers and come from Steam. News belongs to the sites it links to.
MoreDesk isn't affiliated with Valve or any of them.

If MoreDesk made your desk a bit nicer, you can [buy me a coffee via PayPal](https://paypal.me/wannabesesh).
Thanks!

## License

[MIT](LICENSE)
