'use strict';
// Accent color from a game's art: the "heaviest" saturated hue, pushed to a brightness
// that reads well on the dark widget. Input is a BGRA buffer (nativeImage.toBitmap()).

function rgb2hsl(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}
function hsl2hex(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  const f = n => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return '#' + [f(0), f(8), f(4)].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
}
const lum = hex => {
  const [r, g, b] = [1, 3, 5].map(i => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= .04 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
  return .2126 * r + .7152 * g + .0722 * b;
};

// Hue histogram of the colored pixels. weight(rgb, s, l) = how much a pixel counts; share = total weight per pixel.
const BINS = 24;
function hues(buf, w, h, weight) {
  const wt = new Float64Array(BINS), sum = Array.from({ length: BINS }, () => [0, 0, 0]), n = w * h;
  for (let i = 0; i < n; i++) {
    const c = [buf[i * 4 + 2] / 255, buf[i * 4 + 1] / 255, buf[i * 4] / 255], [hh, s, l] = rgb2hsl(...c);   // BGRA
    if (s < .3 || l < .15 || l > .88) continue;            // grey, black or blown-out pixels are not a color
    const k = Math.floor(hh / (360 / BINS)) % BINS, v = weight(c, s, l);
    wt[k] += v; c.forEach((x, j) => { sum[k][j] += x * v; });
  }
  return { wt, share: wt.reduce((a, x) => a + x, 0) / n, mean: k => rgb2hsl(...sum[k].map(x => x / wt[k])) };
}

function pickAccent(buf, w, h) {
  const { wt, share, mean } = hues(buf, w, h, (c, s, l) => s * (1 - Math.abs(l - .5)));
  if (share < .025) return null;                             // almost colorless art: keep the default accent
  // best hue counting neighbor bins (gradients smear across 2-3 bins)
  let best = 0, score = -1;
  for (let k = 0; k < BINS; k++) {
    const sc = wt[k] + .5 * (wt[(k + 1) % BINS] + wt[(k + BINS - 1) % BINS]);
    if (wt[k] && sc > score) { score = sc; best = k; }
  }
  const [hh, s] = mean(best), acc = hsl2hex(hh, Math.max(s, .72), .62);
  return { acc, ink: lum(acc) > .3 ? hsl2hex(hh, .5, .07) : '#ffffff' };
}

// Accent for the second screen: one thin line on a dark picture, so a small but vivid spot of color is enough
// (the red of a mostly grey cover). Hues are weighted by chroma squared; null = truly colorless art.
function pickSceneAccent(buf, w, h) {
  const { wt, share, mean } = hues(buf, w, h, c => (Math.max(...c) - Math.min(...c)) ** 2);
  if (share < .002) return null;
  const [hh, s] = mean(wt.indexOf(Math.max(...wt)));
  return hsl2hex(hh, Math.max(s, .85), .61);
}

// How a game's logo must be treated on dark: 'ink' = dark grey, paint it light; 'dim' = dark but colored, brighten; '' = fine
function logoTone(buf, w, h) {
  let n = 0, lm = 0, sat = 0;
  for (let i = 0; i < w * h; i++) {
    const a = buf[i * 4 + 3]; if (a < 128) continue;
    const c = [buf[i * 4 + 2], buf[i * 4 + 1], buf[i * 4]].map(x => Math.min(255, x * 255 / a));   // the bitmap is premultiplied
    n++; lm += .3 * c[0] + .59 * c[1] + .11 * c[2]; sat += Math.max(...c) - Math.min(...c);
  }
  return !n || lm / n >= 60 ? '' : sat / n < 30 ? 'ink' : 'dim';
}

module.exports = { pickAccent, pickSceneAccent, logoTone };
