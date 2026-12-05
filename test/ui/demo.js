// Demo Steam library for the UI harness and README screenshots: public app ids, art from Steam's CDN.
// Nothing here comes from a real account.
(() => {
  const CDN = (id, f) => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/${f}`;
  const LIST = [
    [1091500, 'Cyberpunk 2077', 'RPG'], [1245620, 'ELDEN RING', 'RPG'], [1086940, "Baldur's Gate 3", 'RPG'],
    [292030, 'The Witcher 3: Wild Hunt', 'RPG'], [489830, 'The Elder Scrolls V: Skyrim Special Edition', 'RPG'], [377160, 'Fallout 4', 'RPG'],
    [374320, 'DARK SOULS III', 'RPG'], [814380, 'Sekiro: Shadows Die Twice', 'RPG'], [990080, 'Hogwarts Legacy', 'RPG'],
    [730, 'Counter-Strike 2', 'Shooters'], [8870, 'BioShock Infinite', 'Shooters'], [7670, 'BioShock', 'Shooters'],
    [1238810, 'Battlefield V', 'Shooters'], [220, 'Half-Life 2', 'Shooters'], [546560, 'Half-Life: Alyx', 'Shooters'],
    [2050650, 'Resident Evil 4', 'Horror'], [883710, 'Resident Evil 2', 'Horror'], [1196590, 'Resident Evil Village', 'Horror'],
    [1888930, 'The Last of Us Part I', 'Horror'],
    [413150, 'Stardew Valley', 'Indie'], [105600, 'Terraria', 'Indie'], [367520, 'Hollow Knight', 'Indie'],
    [1145360, 'Hades', 'Indie'], [588650, 'Dead Cells', 'Indie'], [646570, 'Slay the Spire', 'Indie'], [1868140, 'DAVE THE DIVER', 'Indie'],
    [620, 'Portal 2', 'Other'], [400, 'Portal', 'Other'], [271590, 'Grand Theft Auto V', 'Other'],
    [1174180, 'Red Dead Redemption 2', 'Other'], [264710, 'Subnautica', 'Other'], [892970, 'Valheim', 'Other'],
    [1593500, 'God of War', 'Other'], [1817070, "Marvel's Spider-Man Remastered", 'Other'], [2358720, 'Black Myth: Wukong', 'Other'],
    [570, 'Dota 2', 'Other'],
  ];
  const now = Math.floor(Date.now() / 1000), DAY = 86400;
  const games = LIST.map(([id, name, col], k) => ({
    id, name, col,
    cover: CDN(id, 'library_600x900.jpg'), hero: CDN(id, 'library_hero.jpg'), logo: CDN(id, 'logo.png'), header: CDN(id, 'header.jpg'),
    // every third game never launched; the rest spread over the last months, newest first
    last: k % 3 === 2 ? 0 : now - Math.round((k * 1.7 + 0.3) * DAY),
    mins: k % 3 === 2 ? 0 : 40 + ((k * 397) % 9000),
    inst: k % 4 !== 3,
  }));
  window.LIBDATA = { cols: ['RPG', 'Shooters', 'Horror', 'Indie', 'Other'], games };
})();
