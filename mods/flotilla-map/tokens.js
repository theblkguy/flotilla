import { layoutOptions, window as appWindow } from "herdr";

// Design tokens for the Flotilla layout: the one place that decides what colors
// mean, how far the scenery sits back, and how things move. Every role reads
// these instead of picking its own, so the whole window stays one system.

export const PIXEL = "PxPlus IBM VGA 8x16";

// Color roles. Status colors only ever mean an agent's status, and the
// interactive color only ever means "you can click this" or "selected".
// Everything else is neutral, so the colored things are the ones that matter.
export function colors(t) {
  return {
    text: t.foreground,
    quiet: t.muted,
    faint: t.dim,
    heading: t.muted,
    interactive: t.accent,
    frame: t.border,
    // The lit inner edge of a bevelled panel.
    bevel: t.input,
    panel: t.surface,
    chrome: t.chrome,
    space: t.canvas,
    // A dark plate behind names drawn over the scenery, so they stay legible.
    plate: `${t.canvas}d9`,
    status: { working: t.working, blocked: t.blocked, done: t.done, idle: t.dim },
  };
}

export function statusColor(t, status) {
  return colors(t).status[status];
}

// Spacing sits on an 8px grid: `half` inside small things (a dot and its
// label, a chip), `one` between and inside panels, `two` between groups.
export const SPACE = { half: 4, one: 8, two: 16 };

// The scenery layer (nebula, planets, the Lattice, traffic, stars) sits
// back at the strength chosen in Settings > Look, so ships, stations and
// L1LY stand forward.
const SCENERY = { low: 0.35, medium: 0.55, high: 0.8 };

export function scenery() {
  return SCENERY[layoutOptions().scenery] ?? SCENERY.medium;
}

export function trafficOn() {
  return layoutOptions().traffic !== false;
}

// Reduced motion (Settings > Look) stops everything ambient: twinkling,
// bobbing, orbits, pulses, flicker, comets and effects. Ships still glide to
// new spots, since where a ship is shows its status.
//
// Ambient motion also rests while Herdr isn't the focused app, unless
// "Animate in the background" is on. GPUI redraws the whole window every
// frame while anything loops, so a resting map costs about half the CPU.
export function stillness() {
  if (layoutOptions().reduced_motion === true) return true;
  return layoutOptions().background_motion !== true && appWindow()?.active === false;
}

// Urgent pulses (a red alert) keep going in the background, since that's
// when they matter most. Only Reduced motion stops them.

// Ambient motion is stepped on one clock, about 8 frames a second, the way
// old pixel-art games animated, instead of GPUI loops that redraw at the
// display's full rate. Each helper below works out where its element is at
// this moment, and the roles that animate redraw every AMBIENT_MS.
export const AMBIENT_MS = 125;

// Where a there-and-back cycle of `period` ms is right now, from 0 to 1 and
// back: a smooth wave, or a straight zigzag for "linear".
function cycle(period, easing) {
  const t = (Date.now() % period) / period;
  return easing === "linear" ? 1 - Math.abs(2 * t - 1) : 0.5 - 0.5 * Math.cos(2 * Math.PI * t);
}

function step(el, property, { from, to, period = 1000, easing }) {
  const value = from + (to - from) * cycle(period, easing);
  // Positions land on whole pixels, like the art.
  return el[property](property === "opacity" ? value : Math.round(value));
}

export function loop(el, property, policy) {
  return stillness() ? el : step(el, property, policy);
}

// Animated text, or one steady frame of it when motion is reduced.
export function frames(el, list, ms) {
  if (stillness()) return el.child(list[Math.floor(list.length / 2)]);
  return el.child(list[Math.floor(Date.now() / ms) % list.length]);
}

// Two speeds of motion. Ambient motion is slow and never asks for attention;
// urgent motion is reserved for what needs you right now.
export const MOTION = {
  ambient: 2400,
  urgent: 500,
  // A blocked ship's shake: quick and small, so it reads as distress. Two
  // clock ticks per cycle, so each frame flips between its two ends.
  shake: 250,
};

// Things that need you pulse; nothing else does. Blocked is urgent, a
// delivery waiting for review is not.
export function pulse(el, urgency) {
  if (urgency === "urgent" ? layoutOptions().reduced_motion === true : stillness()) return el;
  return urgency === "urgent"
    ? step(el, "opacity", { from: 0.35, to: 1, period: MOTION.urgent })
    : step(el, "opacity", { from: 0.6, to: 1, period: MOTION.ambient });
}
