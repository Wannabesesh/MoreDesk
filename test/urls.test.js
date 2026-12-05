'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { isExternalAllowed, isOwnPage, inDir } = require('../src/urls');

test('external: http(s) and known steam verbs pass', () => {
  for (const u of ['https://store.steampowered.com/app/10', 'http://example.com', 'steam://rungameid/10', 'steam://install/10',
    'steam://nav/downloads', 'steam://store/10', 'steam://openurl/https://x.com', 'steam://url/StoreAppPage/10'])
    assert.ok(isExternalAllowed(u), u);
});

test('external: other schemes and steam verbs are refused', () => {
  for (const u of ['file:///C:/Windows/notepad.exe', 'javascript:alert(1)', 'steam://run/10//-console', 'steam://exit',
    'steam://uninstall/10', 'ms-settings:privacy', 'not a url'])
    assert.ok(!isExternalAllowed(u), u);
});

test('own page: only index.html/big.html of the app folder', () => {
  const root = 'C:\\App';
  assert.ok(isOwnPage('file:///C:/App/index.html', root));
  assert.ok(isOwnPage('file:///C:/App/big.html#x', root));
  assert.ok(!isOwnPage('file:///C:/App/test/ui/ui-test.html', root));
  assert.ok(!isOwnPage('file:///C:/Users/x/Downloads/evil.html', root));
  assert.ok(!isOwnPage('https://example.com/index.html', root));
});

test('inDir: path must be inside the folder, not a sibling with the same prefix', () => {
  const dir = 'C:\\Steam\\appcache\\librarycache';
  assert.ok(inDir('C:\\Steam\\appcache\\librarycache\\10\\a.jpg', dir));
  assert.ok(!inDir('C:\\Steam\\appcache\\librarycache2\\a.jpg', dir));
  assert.ok(!inDir('C:\\Steam\\appcache\\librarycache\\..\\..\\x.jpg', dir));
});

test('safeImage keeps only https images; protocol-relative becomes https', () => {
  const { safeImage } = require('../src/urls');
  assert.strictEqual(safeImage('https://cdn.site/x.jpg'), 'https://cdn.site/x.jpg');
  assert.strictEqual(safeImage('//cdn.site/x.jpg'), 'https://cdn.site/x.jpg');
  assert.strictEqual(safeImage('  https://cdn.site/y.png '), 'https://cdn.site/y.png');
  for (const bad of ['file://attacker/share/x.jpg', 'http://cdn.site/x.jpg', '\\\\attacker\\x.jpg', '/local/x.jpg', 'javascript:alert(1)', 'data:image/png;base64,AA', '', null, undefined])
    assert.strictEqual(safeImage(bad), null, String(bad));
});
