'use strict';
const test = require('node:test');
const assert = require('node:assert');
const env = require('../src/steamenv');
const { appinfo, appinfoShard, collection } = require('./helpers/fakesteam');

test('parseSteamPathReg reads SteamPath from reg query output', () => {
  const out = '\r\nHKEY_CURRENT_USER\\Software\\Valve\\Steam\r\n    SteamPath    REG_SZ    c:/program files (x86)/steam\r\n\r\n';
  assert.strictEqual(env.parseSteamPathReg(out), 'c:/program files (x86)/steam');
  assert.strictEqual(env.parseSteamPathReg(''), null);
});

const LOGIN = `"users"
{
	"76561198000000000"
	{
		"AccountName"		"alice"
		"PersonaName"		"Alice"
		"MostRecent"		"0"
		"Timestamp"		"100"
	}
	"76561197960287930"
	{
		"AccountName"		"bob"
		"PersonaName"		"Bobby"
		"MostRecent"		"1"
		"Timestamp"		"200"
	}
}`;

test('parseLoginUsers lists accounts with accountId and the most recent one first', () => {
  const u = env.parseLoginUsers(LOGIN);
  assert.deepStrictEqual(u.map(x => [x.accountId, x.name, x.persona, x.mostRecent]),
    [['22202', 'bob', 'Bobby', true], ['39734272', 'alice', 'Alice', false]]);
  assert.deepStrictEqual(env.parseLoginUsers('garbage'), []);
});

test('parseLibraryFolders returns every library path with single backslashes', () => {
  const vdf = '"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"C:\\\\Program Files (x86)\\\\Steam"\n\t}\n\t"1"\n\t{\n\t\t"path"\t\t"D:\\\\SteamLibrary"\n\t}\n}';
  assert.deepStrictEqual(env.parseLibraryFolders(vdf), ['C:\\Program Files (x86)\\Steam', 'D:\\SteamLibrary']);
});

const CLOUD = JSON.stringify([
  collection('favorite', { id: 'favorite', name: 'Favorites', added: [10, 20], removed: [] }),
  collection('hidden', { id: 'hidden', name: 'Hidden', added: [30], removed: [] }),
  collection('uc-a', { id: 'uc-a', name: 'Shooters', added: [10, 40], removed: [] }),
  collection('uc-b', null, { is_deleted: true }),
  collection('uc-c', { id: 'uc-c', name: 'Smart', added: [], filterSpec: { nFormatVersion: 2 } }),
  ['showcases.x', { key: 'showcases.x', value: '{}' }],
]);

test('parseCloudCollections keeps static collections, separates favorites and hidden', () => {
  const c = env.parseCloudCollections(CLOUD);
  assert.deepStrictEqual([...c.hidden], [30]);
  assert.deepStrictEqual(c.cols, [{ name: 'Favorites', ids: [10, 20], favorite: true }, { name: 'Shooters', ids: [10, 40] }]);
  assert.deepStrictEqual(env.parseCloudCollections('{broken'), { hidden: new Set(), cols: [] });
});

test('parseAppInfo reads name and type of every app (v0x29 with string table)', () => {
  const m = env.parseAppInfo(appinfo([{ id: 10, name: 'Counter-Strike', type: 'Game' }, { id: 228980, name: 'Steamworks Common Redistributables', type: 'Tool' }]));
  assert.deepStrictEqual(m.get(10), { name: 'Counter-Strike', type: 'game' });
  assert.deepStrictEqual(m.get(228980), { name: 'Steamworks Common Redistributables', type: 'tool' });
  assert.strictEqual(env.parseAppInfo(Buffer.from('nope')).size, 0);
});

test('parseAppInfo reads a shard of the split cache; a truncated one gives what it can', () => {
  const b = appinfoShard([{ id: 10, name: 'Counter-Strike', type: 'Game' }, { id: 228980, name: 'Redistributables', type: 'Tool' }]);
  const m = env.parseAppInfo(b);
  assert.deepStrictEqual([...m], [[10, { name: 'Counter-Strike', type: 'game' }], [228980, { name: 'Redistributables', type: 'tool' }]]);
  assert.deepStrictEqual([...env.parseAppInfo(b.subarray(0, b.length - 10)).keys()], [10]);
  assert.strictEqual(env.parseAppInfo(b.subarray(0, 30)).size, 0);
});

test('findSteamPath tries the folder the user picked first, and skips it if it is not a Steam folder', async () => {
  const { findSteamPath } = require('../src/steamenv');
  const path = require('path');
  const ok = new Set([path.join(path.normalize('D:/Games/Steam'), 'steamapps'), path.join(path.normalize('C:/Program Files (x86)/Steam'), 'steamapps')]);
  const exists = p => ok.has(p);
  assert.strictEqual(await findSteamPath({ exists, preferred: 'D:/Games/Steam' }), path.normalize('D:/Games/Steam'));
  assert.strictEqual(await findSteamPath({ exists, preferred: 'E:/Nothing' }), path.normalize('C:/Program Files (x86)/Steam'));
});
