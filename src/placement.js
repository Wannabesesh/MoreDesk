'use strict';
// Where the widget goes. Pure functions over Electron's display list, so they can be tested without a screen.

// the chosen monitor, or the rightmost one (usually the "second" monitor)
const pickDisplay = (displays, id) => displays.find(d => d.id === id)
  || [...displays].sort((a, b) => b.bounds.x - a.bounds.x)[0];

// top half of the monitor, full width with a margin
function defaultBounds(d) {
  const wa = d.workArea, m = 16;
  return { x: wa.x + m, y: wa.y + m, width: wa.width - 2 * m, height: Math.round(wa.height / 2) - m };
}

// enough of the window's top edge is on this work area to grab it
const within = (b, wa) => b.x + 100 > wa.x && b.x < wa.x + wa.width - 100 && b.y >= wa.y - 20 && b.y < wa.y + wa.height - 40;

// Saved bounds count only on the widget's own monitor. If that monitor is gone, the widget gets a default
// spot on what is left, and the saved bounds are kept (not overwritten) for when the monitor comes back.
function place({ displays, display, saved }) {
  const d = pickDisplay(displays, display);
  return saved && within(saved, d.workArea) ? saved : defaultBounds(d);
}

// the monitor that holds most of the window
function displayOf(displays, b) {
  const area = d => {
    const a = d.bounds;
    const w = Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x);
    const h = Math.min(b.y + b.height, a.y + a.height) - Math.max(b.y, a.y);
    return Math.max(0, w) * Math.max(0, h);
  };
  return [...displays].sort((x, y) => area(y) - area(x))[0];
}

module.exports = { pickDisplay, defaultBounds, place, displayOf };
