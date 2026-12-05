'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { pickTrailer, getTrailer } = require('../src/trailer');

const mv = (o) => ({ id: 1, name: 'Trailer', hls_h264: 'https://video.example/h.m3u8', ...o });

test('pickTrailer prefers the highlighted movie and its HLS stream', () => {
  const r = pickTrailer([mv({ id: 1, hls_h264: 'https://v/a.m3u8' }), mv({ id: 2, highlight: true, hls_h264: 'https://v/b.m3u8' })]);
  assert.deepStrictEqual(r, { url: 'https://v/b.m3u8', kind: 'hls' });
});

test('pickTrailer falls back to old mp4/webm fields', () => {
  assert.deepStrictEqual(pickTrailer([{ id: 3, mp4: { max: 'https://v/c.mp4' } }]), { url: 'https://v/c.mp4', kind: 'file' });
});

test('pickTrailer returns null without movies or with non-https urls', () => {
  assert.strictEqual(pickTrailer(undefined), null);
  assert.strictEqual(pickTrailer([mv({ hls_h264: 'http://v/x.m3u8' })]), null);
});

test('getTrailer calls the API once per app and caches the answer, including "no trailer"', async () => {
  let calls = 0;
  const API = { 1030300: { success: true, data: { movies: [mv({ highlight: true })] } }, 668580: { success: true, data: {} } };
  const fetchJson = async url => { calls++; const id = url.match(/appids=(\d+)/)[1]; return { [id]: API[id] }; };   // like real Steam: { "<id>": {...} }
  const cache = new Map();
  assert.deepStrictEqual(await getTrailer(1030300, { fetchJson, cache }), { url: 'https://video.example/h.m3u8', kind: 'hls' });
  await getTrailer(1030300, { fetchJson, cache });
  assert.strictEqual(await getTrailer(668580, { fetchJson, cache }), null);
  await getTrailer(668580, { fetchJson, cache });
  assert.strictEqual(calls, 3);   // 1030300: one request; 668580: own region + retry with cc=us
});

test('getTrailer retries with cc=us when trailers are hidden in the home region', async () => {
  const urls = [];
  const fetchJson = async url => { urls.push(url); return { 668580: { success: true, data: { movies: /cc=us/.test(url) ? [mv({ hls_h264: 'https://v/us.m3u8' })] : [] } } }; };
  assert.deepStrictEqual(await getTrailer(668580, { fetchJson, cache: new Map() }), { url: 'https://v/us.m3u8', kind: 'hls' });
  assert.strictEqual(urls.length, 2);
});

test('getTrailer sends the age-check cookie only when adult trailers are allowed', async () => {
  const seen = [];
  const fetchJson = async (url, o) => { seen.push(!!(o && o.adult)); return { 10: { success: true, data: { movies: [mv({})] } } }; };
  await getTrailer(10, { fetchJson, cache: new Map() });
  await getTrailer(10, { fetchJson, cache: new Map(), adult: true });
  assert.deepStrictEqual(seen, [false, true]);
});

test('getTrailer caches per adult setting, so turning it on fetches again', async () => {
  let calls = 0;
  const fetchJson = async () => { calls++; return { 10: { success: true, data: { movies: [mv({})] } } }; };
  const cache = new Map();
  await getTrailer(10, { fetchJson, cache }); await getTrailer(10, { fetchJson, cache, adult: true });
  assert.strictEqual(calls, 2);
});
