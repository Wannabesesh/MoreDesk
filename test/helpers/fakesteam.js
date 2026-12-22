'use strict';
// A tiny fake Steam install on disk for tests: appinfo.vdf, art cache, manifests, localconfig, collections.
const fs = require('fs');
const os = require('os');
const path = require('path');

// appinfo.vdf v0x29: header, records, string table at the end
function appinfo(apps) {
  const strings = ['appinfo', 'common', 'name', 'type'];
  const sid = s => strings.indexOf(s);
  const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
  const kvStr = (k, v) => Buffer.concat([Buffer.from([1]), u32(sid(k)), Buffer.from(v + '\0', 'utf8')]);
  const kvObj = (k, body) => Buffer.concat([Buffer.from([0]), u32(sid(k)), body, Buffer.from([8])]);
  const parts = [];
  for (const a of apps) {
    const body = Buffer.concat([kvObj('appinfo', kvObj('common', Buffer.concat([kvStr('name', a.name), kvStr('type', a.type)]))), Buffer.from([8])]);
    const hdr = Buffer.alloc(60);
    parts.push(Buffer.concat([u32(a.id), u32(hdr.length + body.length), hdr, body]));
  }
  parts.push(u32(0));
  const head = Buffer.alloc(16); head.writeUInt32LE(0x07564429, 0); head.writeUInt32LE(1, 4);
  const recs = Buffer.concat(parts);
  head.writeBigInt64LE(BigInt(16 + recs.length), 8);
  const table = Buffer.concat([u32(strings.length), ...strings.map(s => Buffer.from(s + '\0'))]);
  return Buffer.concat([head, recs, table]);
}

// the sharded cache (Steam since December 2026): appcache/appinfo/appinfo_XX.vdf. 44-byte header, 80-byte index
// records, string table, then per app a 20-byte prefix and the same KV body
function appinfoShard(apps, n = 0) {
  const old = appinfo(apps), strings = Buffer.from(['appinfo', 'common', 'name', 'type'].join('\0') + '\0');
  const bodies = [], index = [];
  let p = 16, off = 0;
  for (const a of apps) {
    const size = old.readUInt32LE(p + 4), body = Buffer.concat([Buffer.alloc(20, 7), old.subarray(p + 8 + 60, p + 8 + size)]);
    const r = Buffer.alloc(80, 0xee); r.writeUInt32LE(a.id, 0); r.writeUInt32LE(off, 4); r.writeUInt32LE(body.length, 8);
    index.push(r); bodies.push(body); off += body.length; p += 8 + size;
  }
  const h = Buffer.alloc(44);
  [0x0756442a, 1, n, 256, apps.length, apps.length * 80, 4, strings.length, off].forEach((v, i) => h.writeUInt32LE(v, i * 4));
  return Buffer.concat([h, ...index, strings, ...bodies]);
}

const collection = (id, value, extra = {}) =>
  [`user-collections.${id}`, { key: `user-collections.${id}`, timestamp: 1, value: value && JSON.stringify(value), ...extra }];

// apps: [{id, name, type, cached?, installed?, last?, mins?}]
function makeSteam({ apps = [], accountId = '1234', collections = [], sharded = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'moredesk-steam-'));
  const w = (rel, data) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
  if (sharded) apps.forEach((a, i) => w(`appcache/appinfo/appinfo_${i.toString(16).padStart(2, '0')}.vdf`, appinfoShard([a], i)));
  else w('appcache/appinfo.vdf', appinfo(apps));
  w('steamapps/libraryfolders.vdf', `"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"${root.replace(/\\/g, '\\\\')}"\n\t}\n}\n`);
  const lc = ['"UserLocalConfigStore"', '{', '\t"apps"', '\t{'];
  for (const a of apps) {
    if (a.cached !== false) w(`appcache/librarycache/${a.id}/library_600x900.jpg`, 'x');
    if (a.installed) w(`steamapps/appmanifest_${a.id}.acf`, `"AppState"\n{\n\t"appid"\t\t"${a.id}"\n\t"name"\t\t"${a.name}"\n\t"StateFlags"\t\t"4"\n}\n`);
    if (a.last || a.mins) lc.push(`\t\t"${a.id}"`, '\t\t{', `\t\t\t"LastPlayed"\t\t"${a.last || 0}"`, `\t\t\t"Playtime"\t\t"${a.mins || 0}"`, '\t\t}');
  }
  lc.push('\t}', '}');
  w(`userdata/${accountId}/config/localconfig.vdf`, lc.join('\n'));
  w(`userdata/${accountId}/config/cloudstorage/cloud-storage-namespace-1.json`, JSON.stringify(collections));
  w('config/loginusers.vdf', `"users"\n{\n\t"${(76561197960265728n + BigInt(accountId)).toString()}"\n\t{\n\t\t"AccountName"\t\t"tester"\n\t\t"PersonaName"\t\t"Tester"\n\t\t"MostRecent"\t\t"1"\n\t}\n}\n`);
  return { root, accountId, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

module.exports = { appinfo, appinfoShard, collection, makeSteam };
