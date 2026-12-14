import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, settings, shared, setShared, openOverlay, checking, hc, panes } from "herdr";
import { PINS_KEY, SELECTED, REPORT, SHIP_POSE, label, shipSprite, shipClass, departSprite, callsign, starfield, fleetNow, sectorsNow, helpersNow, beaconsNow, cargoNow, commsNow, collisionsNow, driftNow, reviewsNow, prsNow, mainCiNow, command, openUrl, visible, demoOn, screensNow } from "./fleet.js";
import { BEACONS_KEY, beaconQueued, beaconShown, beaconWord, fetchBeacon } from "./beacons.js";
import { CARGO_KEY, CARGO_POLL_MS, crates, fetchCargo } from "./cargo.js";
import { COLLISIONS_KEY, COLLISIONS_POLL_MS, COMMS_TRAVEL_MS, COMMS_LINGER_MS, ticketKey, formations, collisionsAmong, fetchCheckout, fetchRepoKey, fetchChangedPaths, travelPoint, dotsBetween } from "./links.js";
import { DRIFT_KEY, DRIFT_POLL_MS, driftTag, fetchDrift } from "./drift.js";
import { SUBAGENTS_KEY, subagentsFrom } from "./subagents.js";
import { SCREENS_KEY, SCREEN_POLL_MS, RESTING_READ_MS, STALL_MS, COMMS_KEY, readScreen, contextLeft, shellCommand, cleanScreen, screenHash, messagesFrom, mergeComms } from "./screens.js";
import { REVIEWS_KEY, REVIEWS_POLL_MS, fetchReviews, waitingLevel, waitingFor } from "./reviews.js";
import { INBOX_KEY, INBOX_POLL_MS, fetchNotifications, inboxFrom } from "./inbox.js";
import { githubUsage } from "./github.js";
import { MAINCI_KEY, MAINCI_POLL_MS, fetchRepo, fetchMainCi } from "./mainci.js";
import { PRS_KEY, PRS_POLL_MS, fetchPr, hasOwnPr, markPrDue, mergeQueueSpot, prFor, prLine } from "./prs.js";
import { phase, PHASE_KEY, DEMO_TRANSMISSION } from "./demo.js";
import { transmission } from "./tad.js";
import { openSectorMenu } from "./sector-menu.js";
import { COLLAPSED_KEY, COLLAPSE_CHOICES_KEY, QUIET_MS, collapsing } from "./collapse.js";
import { PIXEL, MOTION, SPACE, AMBIENT_MS, colors, pulse, scenery, trafficOn, stillness, loop, frames } from "./tokens.js";

// Sprite sizes on screen. art.py draws them at double detail, so most show
// at 1.5x their pixel grid to stay the same size on the map.
const STATION = { w: 57, h: 45 };
// A collapsed sector (see collapse.js): a small station near the top of its
// box, its ships orbiting it, and its name plate under the orbit. Its spot is
// kept where a full station's would be, so pins and drags work the same.
const MINI = { w: 33, h: 30 };
const MINI_SHIP = { w: 24, h: 12 };
const SMALL = { w: 100, h: 66, cy: 22 };
const ORBIT = { rx: 36, ry: 14, ms: 30000 };
const MAX_ORBITERS = 6;
// Collapsed sectors line up along the bottom of the station area, about
// this far apart.
const BELT_SLOT = 110;
// Crates stand beside a station, above its nameplate.
const CRATE = { w: 18, h: 14 };
// A press has to move this far before it's a drag rather than a click.
const DRAG_START_PX = 4;
const NAMEPLATE_H = 20;
// L1LY shows at 2x: it's the map's centerpiece.
const HALL = { w: 196, h: 84 };
// The hall and the two label lines under it.
const HALL_BLOCK = HALL.h + 44;
const SHIP = { w: 58, h: 22 };
// Ships are spaced by their name labels, which are wider than the sprites.
const LABEL_W = 140;
// How much of its name a ship shows. A crowded map steps down a tier at a
// time: full names, then callsigns in a narrower box (it still fits a
// DELIVERED! tag), then no name plate at all, only the hull. The full name is
// always in the tooltip.
const PLATES = ["name", "callsign", "none"];
const PLATE_W = { name: LABEL_W, callsign: 92, none: 92 };
// A ship with a name plate keeps room under it for its mission pips, and its
// fuel gauge shares their row, to their right. A bare hull keeps 4px under it
// for the gauge alone.
const PIPS_H = 14;
const PLATE_H = { name: 26 + PIPS_H, callsign: 26 + PIPS_H, none: 10 };
const FLY = { duration: 1800, easing: "ease-in-out" };
// A departing ship turns toward a random point in space and dwindles into
// the distance there, off on a new mission. It flies a straight line, so its
// turned sprite and warp streaks lie exactly along its path; shrinking late
// (ease-in) keeps it big while it travels. It is pruned once it's gone.
const DEPART_MS = 3200;
const DEPART_ALONG = { duration: DEPART_MS, easing: "ease-in-out" };
// Full size for most of the trip, then shrink and fade over the last stretch.
const DEPART_SHRINK = { duration: 1400, delay: DEPART_MS - 1400, easing: "ease-in" };

function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

const LATTICE = 176;

// Couriers dock in a row beside L1LY, one per pull request waiting on your
// review. The row has room for MAX_COURIERS and a "+N" for the rest, with a
// label under it.
const COURIER = { w: 20, h: 12 };
const MAX_COURIERS = 6;
const COURIER_GAP = 4;
const COURIER_ROW = { w: MAX_COURIERS * (COURIER.w + COURIER_GAP) + 28, h: COURIER.h + SPACE.half + NAMEPLATE_H };

// Where the courier row docks: left of L1LY's hull, or right of it when L1LY
// sits too close to the map's left edge.
function courierDock(hall) {
  const left = hall.x - COURIER_ROW.w - SPACE.one;
  return {
    x: left >= 4 ? left : hall.x + HALL.w + SPACE.one,
    y: hall.y + (HALL.h - COURIER_ROW.h) / 2,
    w: COURIER_ROW.w,
    h: COURIER_ROW.h,
    side: left >= 4 ? "left" : "right",
  };
}

// The map's zones. Stations keep to a region on the left; L1LY and
// the Lattice own the right. Everything is placed relative to these, so
// the map holds together at any size and any number of sectors.
function zones(width, height) {
  return {
    stations: { x: width * 0.04, y: height * 0.2, w: width * 0.44, h: height * 0.66 },
    hall: { x: width * 0.7 - HALL.w / 2, y: Math.max(28, height * 0.12) },
    lattice: { x: width * 0.6, y: Math.max(height * 0.62, height - 150) },
  };
}

// Stations fill their region as a grid with as many columns as its shape
// suits, every other row and column nudged so it reads as space, not a table.
// A pinned spot as map coordinates, kept on the map with room for a
// station's beacon above and its name below.
function pinned(pin, width, height, size) {
  return {
    x: clamp(pin.fx * width, 4, width - size.w - 4),
    y: clamp(pin.fy * height, BEACON_H + 4, height - size.h - 24),
  };
}

// The box a collapsed sector covers, for a station spot.
function smallBox(spot) {
  return { x: spot.x + STATION.w / 2 - SMALL.w / 2, y: spot.y + STATION.h / 2 - SMALL.cy, w: SMALL.w, h: SMALL.h };
}

// Collapsed sectors that aren't pinned share rows along the bottom of the
// station area, and the open ones fill the grid above them.
function chart(width, height, sectors, pins, reviewing, collapsed = new Set()) {
  const zone = zones(width, height);
  if (pins.hall) zone.hall = pinned(pins.hall, width, height, { w: HALL.w, h: HALL_BLOCK });
  zone.couriers = reviewing ? courierDock(zone.hall) : null;
  const belt = sectors.filter((s) => collapsed.has(s.id) && !pins.stations?.[s.id]);
  const beltCols = Math.max(1, Math.floor(zone.stations.w / BELT_SLOT));
  const beltH = Math.ceil(belt.length / beltCols) * SMALL.h;
  // The belt sits under the station area when the map has room below it,
  // and takes the bottom of the area when it doesn't.
  const beltTop = Math.min(zone.stations.y + zone.stations.h, height - 8 - beltH);
  const region = { ...zone.stations, h: belt.length ? beltTop - zone.stations.y : zone.stations.h };
  const small = new Map(belt.map((s, i) => {
    const row = Math.floor(i / beltCols);
    const inRow = Math.min(beltCols, belt.length - row * beltCols);
    const middle = region.x + (region.w / inRow) * ((i % beltCols) + 0.5);
    const top = beltTop + row * SMALL.h;
    return [s.id, { x: middle - STATION.w / 2, y: top + SMALL.cy - STATION.h / 2 }];
  }));
  for (const s of sectors) {
    const pin = pins.stations?.[s.id];
    if (collapsed.has(s.id) && pin) small.set(s.id, pinned(pin, width, height, STATION));
  }
  sectors = sectors.filter((s) => !collapsed.has(s.id));
  const n = Math.max(1, sectors.length);
  // Columns follow the whole station area's shape, so the belt only makes
  // rows shorter and never squeezes stations closer side by side.
  const cols = Math.min(n, Math.max(1, Math.ceil(Math.sqrt((n * region.w) / zone.stations.h / 1.6))));
  const rows = Math.ceil(n / cols);
  const cell = { w: region.w / cols, h: region.h / rows };
  const stations = new Map(sectors.map((s, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = region.x + cell.w * (col + 0.5) - STATION.w / 2 + (row % 2 ? cell.w * 0.15 : 0);
    const y = region.y + cell.h * (row + 0.5) - STATION.h / 2 + (col % 2 ? cell.h * 0.12 : -cell.h * 0.12);
    const pin = pins.stations?.[s.id];
    return [s.id, pin ? pinned(pin, width, height, STATION) : { x, y: clamp(y, 40, height - STATION.h - 40) }];
  }));
  return { ...zone, stations, small };
}

// Room above a station for its pull request beacon.
const BEACON_H = 24;
// Room under a station's name plate for its drift tag.
const DRIFT_H = 22;

function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

// A HELP! or DELIVERED! tag stands this far above the hull.
const TAG_H = 22;

// What a ship covers on the map: its hull and the name plate under it, and
// its tag above when it has one.
function shipBox(spot, tagged, plate = "name") {
  const top = tagged ? TAG_H : 0;
  return { x: spot.x, y: spot.y - top, w: PLATE_W[plate], h: SHIP.h + PLATE_H[plate] + top };
}

// Where settle tries a crowded ship instead, nearest first: half a label
// across or a row up or down at a time. Rows are cheaper than columns, so a
// ship stays near the line its status put it on.
const ROW_H = 26;
const NUDGES = [];
for (let col = -3; col <= 3; col++) {
  for (let row = -8; row <= 8; row++) NUDGES.push({ dx: (col * LABEL_W) / 2, dy: row * ROW_H });
}
NUDGES.sort((a, b) => Math.hypot(a.dx, a.dy * 2) - Math.hypot(b.dx, b.dy * 2));

// Moves each ship off anything it would cover: stations and their names, the
// hall, the Lattice and ships already placed. It takes the nearest free spot,
// so ships stay near where their status put them. If the map is truly full,
// a ship keeps its spot rather than leaving the map. Returns the spots and
// how many ships had to keep an overlapping one.
function settle(spots, tagged, plates, map, width, height) {
  const taken = [
    // A beacon tag can be wider than the station, so a station keeps a label's
    // width clear. Every station keeps room for a drift tag, so ships don't
    // move when one appears.
    ...[...map.stations.values()].map((st) => ({ x: st.x - 20, y: st.y - BEACON_H, w: Math.max(STATION.w + 40, LABEL_W), h: STATION.h + 24 + BEACON_H + DRIFT_H })),
    ...[...map.small.values()].map(smallBox),
    { x: map.hall.x, y: map.hall.y, w: HALL.w, h: HALL_BLOCK },
    { x: map.lattice.x, y: map.lattice.y, w: LATTICE, h: LATTICE },
    ...(map.couriers ? [map.couriers] : []),
  ];
  const bottom = height - SHIP.h - 22;
  const settled = new Map();
  const right = width - SHIP.w - 70;
  const top = 30;
  let crowded = 0;
  for (const [address, wanted] of spots) {
    const tag = tagged.has(address);
    const plate = plates.get(address) ?? "name";
    const fits = (spot) => spot.x >= 4 && spot.x <= right && spot.y - (tag ? TAG_H : 0) >= top && spot.y <= bottom
      && !taken.some((box) => overlaps(shipBox(spot, tag, plate), box));
    const near = NUDGES.map(({ dx, dy }) => ({ x: wanted.x + dx, y: wanted.y + dy })).find(fits);
    // On a crowded map the nearby spots can all be taken: then the nearest
    // free spot anywhere on the map.
    const anywhere = () => {
      const spots = [];
      for (let x = 4; x <= right; x += LABEL_W / 2) {
        for (let y = top + TAG_H; y <= bottom; y += ROW_H) spots.push({ x, y });
      }
      return spots
        .filter(fits)
        .sort((a, b) => Math.hypot(a.x - wanted.x, a.y - wanted.y) - Math.hypot(b.x - wanted.x, b.y - wanted.y))[0];
    };
    const free = near ?? anywhere();
    if (!free) crowded += 1;
    const spot = free ?? wanted;
    taken.push(shipBox(spot, tag, plate));
    settled.set(address, spot);
  }
  return { spots: settled, crowded };
}

// Where each ship should be. Docked ships line up beside their station,
// ships in flight head out toward the hall, ships needing help hover over
// their station, and deliveries park under L1LY.
function berths(fleet, map, width, height, selected) {
  const counts = new Map();
  const next = (key) => {
    const k = counts.get(key) ?? 0;
    counts.set(key, k + 1);
    return k;
  };
  const spots = new Map();
  for (const a of fleet) {
    const home = map.stations.get(a.space) ?? { x: 20, y: height / 2 };
    let x;
    let y;
    if (a.status === "done") {
      const k = next("hall");
      x = map.hall.x - 100 + (k % 3) * LABEL_W;
      y = map.hall.y + HALL_BLOCK + 26 + Math.floor(k / 3) * 46;
    } else if (a.status === "blocked") {
      const k = next(`${a.space}:blocked`);
      x = home.x - 4 + k * LABEL_W;
      y = home.y - 58;
    } else if (a.status === "working") {
      const k = next(`${a.space}:working`);
      const f = 0.3 + 0.18 * (k % 3);
      x = home.x + (map.hall.x - home.x) * f;
      y = home.y + (map.hall.y - home.y) * f + (k % 2 ? 34 : -6);
    } else {
      const k = next(`${a.space}:idle`);
      x = home.x + STATION.w + 34 + Math.floor(k / 3) * LABEL_W;
      y = home.y - 14 + (k % 3) * 44;
    }
    spots.set(a.address, { x: clamp(x, 4, width - SHIP.w - 70), y: clamp(y, 30, height - SHIP.h - 22) });
  }
  const tagged = new Set(fleet.filter((a) => a.status === "blocked" || a.status === "done").map((a) => a.address));
  // The selected ship and red alerts always keep their full names: they're
  // the ones you need to read.
  const steps = fleet.filter((a) => a.address !== selected && a.status !== "blocked");
  let placed = null;
  for (const tier of PLATES) {
    const plates = new Map(steps.map((a) => [a.address, tier]));
    placed = { ...settle(spots, tagged, plates, map, width, height), plates };
    if (placed.crowded === 0) break;
  }
  return { spots: placed.spots, plates: placed.plates };
}

function bubble(t, text, color, urgency) {
  const bubbleEl = div()
    .absolute()
    .top(-22)
    .left(0)
    .px(SPACE.half)
    .bg(colors(t).panel)
    .border(1)
    .border_color(color)
    .text_color(color)
    .whitespace_nowrap()
    .child(text);
  return pulse(bubbleEl, urgency);
}

// A name drawn over the scenery, on a dark plate so it stays legible.
function nameplate(t, text, color, maxWidth) {
  return div().max_w(maxWidth).truncate().px(SPACE.half).bg(colors(t).plate).text_color(color).child(text);
}

// The hull image's box is square so a ship turned to any heading fits.
// Images keep their aspect, so the flat ship still draws at 58x22, and the
// box overhangs its 58x22 slot so ships take no extra room. Live ships
// declare the size transitions too: GPUI only animates later changes to a
// property an element already declared, and departingShip shrinks it.
const HULL_BOX = { w: 58, h: 58 };

// The hull stays centered on its slot at any size, so a departing ship
// shrinks in place on its path instead of sliding off it.
function hullSlot(address, sprite, size) {
  return div().relative().w(SHIP.w).h(SHIP.h).flex_none()
    .child(image(sprite).id(`hull-${address}`).absolute().left((SHIP.w - size.w) / 2).top((SHIP.h - size.h) / 2)
      .w(size.w).h(size.h)
      .transition("width", DEPART_SHRINK)
      .transition("height", DEPART_SHRINK)
      .transition("left", DEPART_SHRINK)
      .transition("top", DEPART_SHRINK));
}

// Helpers fly as escort probes around their parent ship, each on its own
// pattern (see escortPath) so no two swarms move in step. Their lights show the helper's
// status; plain programs like a dev server count as idle.
const ESCORT = { w: 20, h: 12 };
const ESCORT_POSE = { working: "working", blocked: "blocked", done: "done" };
const MAX_ESCORTS = 4;

// A helper running inside its agent's session flies as a drone with violet
// lights; a helper terminal flies as an escort lit by its status.
function escortSprite(h) {
  if (h.kind === "agent") return "mods/flotilla-map/escort-agent.svg";
  return `mods/flotilla-map/escort-${ESCORT_POSE[h.status] ?? "idle"}.svg`;
}

function escorts(helpers) {
  return helpers.slice(0, MAX_ESCORTS).map((h, i) => {
    // Held still, escorts line up above the ship.
    const escort = div()
      .id(`escort-${h.address}`)
      .absolute()
      .left(-ESCORT.w / 2 + i * (ESCORT.w + 2))
      .top(-ESCORT.h - 4)
      .tooltip(h.kind === "agent" ? `Sub-agent: ${h.name}` : `Helper: ${h.name || h.address}`)
      .child(image(escortSprite(h)).w(ESCORT.w).h(ESCORT.h));
    const path = escortPath(h.address, i);
    return loop(loop(escort, "left", path.across), "top", path.updown);
  });
}

// A number from 0 to 1 that stays the same for a given address and salt, so
// an escort keeps its pattern from one frame to the next.
function seeded(address, salt) {
  let n = 2166136261 ^ salt;
  for (const ch of address) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  // Mixing the bits once more means addresses one character apart still get
  // unrelated values.
  n = Math.imul(n ^ (n >>> 16), 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  n ^= n >>> 16;
  return ((n >>> 0) % 1000) / 1000;
}

// Each escort flies its own pattern around its ship: which way it starts,
// how fast it crosses and climbs (their ratio sets the shape of the path),
// how far it ranges and whether it glides or sweeps evenly.
function escortPath(address, i) {
  const r = (salt) => seeded(address, salt);
  const left = -ESCORT.w - 2 - r(1) * 10 + i * 4;
  const right = SHIP.w + 4 + r(2) * 10 - i * 4;
  const high = -ESCORT.h - 4 - r(3) * 6;
  const low = SHIP.h + 6 + r(4) * 6;
  const easing = r(5) < 0.3 ? "linear" : "ease-in-out";
  return {
    across: r(6) < 0.5
      ? { from: left, to: right, period: MOTION.ambient * (1.6 + r(7) * 1.4), easing }
      : { from: right, to: left, period: MOTION.ambient * (1.6 + r(7) * 1.4), easing },
    updown: r(8) < 0.5
      ? { from: high, to: low, period: MOTION.ambient * (0.9 + r(9) * 1.1) }
      : { from: low, to: high, period: MOTION.ambient * (0.9 + r(9) * 1.1) },
  };
}

// A helper that just finished peels off its ship and flies home to its
// sector's station: one frame where the ship is, then the glide.
function returningEscort(address, ghost) {
  const spot = ghost.flying ? ghost.to : ghost.from;
  return div()
    .id(`returning-${address}`)
    .absolute()
    .left(spot.x)
    .top(spot.y)
    .transition("left", FLY)
    .transition("top", FLY)
    .opacity(ghost.flying ? 0.4 : 1)
    .transition("opacity", FLY)
    .child(image(ghost.sprite).w(ESCORT.w).h(ESCORT.h));
}

// What a ship's tooltip quotes from its agent: the first sentence of the
// latest message, cut to fit.
// A few words, not a sentence: filler openings go ("I'll", "Now,"), it stops
// at the first clause break, and it's cut on a word boundary.
const PEEK_CHARS = 40;
const PEEK_FRESH_MS = 15000;
const PEEK_FILLER = /^(?:(?:ok(?:ay)?|so|now|alright|great|done|next|first|right)[,.!:]?\s+|i(?:['’]ll| will|['’]m| am|['’]ve| have)\s+(?:now\s+)?)+/i;

function peekLine(text) {
  const sentence = (text.match(/^[^.!?]*[.!?]?/) ?? [text])[0].replace(/[.!?]$/, "").trim();
  const trimmed = sentence.replace(PEEK_FILLER, "");
  const clause = trimmed.split(/[,;:(\u2014]|\s(?:and|so|but|because|which|then)\s/)[0].trim() || trimmed;
  const short = clause.length > PEEK_CHARS ? `${clause.slice(0, PEEK_CHARS).replace(/\s+\S*$/, "")}…` : clause;
  return short.charAt(0).toUpperCase() + short.slice(1);
}

// `turning` is the heading sprite while the ship flies between spots; it
// levels out to its status pose on arrival.
// Mission pips: four steps a pull request goes through, draft, in review,
// approved and mergeable, filled as far as it has come. Whatever holds it up
// (conflicts, changes requested, failing checks) turns them red, with a
// pulsing pip on the step it's stuck before. A merged PR's pips go violet.
const PIP = 6;
const MERGED_PIPS = "#c77dff";

function missionPips(t, pr) {
  const c = colors(t);
  // Queued to merge (auto-merge or a merge queue): all four green, the last
  // one pulsing, on its way in.
  const queued = Boolean(pr.queued) && !pr.merged && !pr.trouble;
  const filled = pr.merged ? MERGED_PIPS : pr.trouble ? c.status.blocked : pr.step === 4 || queued ? c.status.done : c.interactive;
  const stuckAt = pr.trouble ? Math.min(4, pr.step + 1) : 0;
  return h_flex().gap(3).px(SPACE.half).pt(SPACE.half)
    .children([1, 2, 3, 4].map((i) => {
      const pip = div().size(PIP).flex_none();
      if (queued) return i === 4 ? pulse(pip.bg(filled), "ambient") : pip.bg(filled);
      if (i === stuckAt && i > pr.step) return pulse(pip.bg(c.status.blocked), "ambient");
      return i <= pr.step || pr.merged ? pip.bg(filled) : pip.border(1).border_color(c.faint);
    }));
}

function openShipMenu(cx, a) {
  cx.stop_propagation();
  openOverlay({ mod: "flotilla-map", props: { role: "ship-menu", address: a.address }, kind: "popup", at: "pointer", width: 240, height: 232 });
}

// One click selects the ship and asks TAD-OHW for a report; the second
// click of a double-click goes to its tab.
function clickShip(event, a) {
  if (event.click_count >= 2) {
    command("agent.focus", { terminal: a.address });
    return;
  }
  setShared(SELECTED, a.address);
  setShared(REPORT, { address: a.address, at: Date.now() });
}

// `peek` is what its tooltip quotes from the agent, and `onHover` asks for a
// fresh one.
function ship(a, spot, t, { selected = false, plate = "name", motion = FLY, turning = null, helpers = [], peek = null, onHover = null, pr = null, health = null } = {}) {
  const name = label(a);
  const c = colors(t);
  const context = health?.context ?? null;
  const stalledFor = a.status === "working" ? health?.stalledFor ?? null : null;
  const shell = a.status === "working" && !turning ? health?.shell ?? null : null;
  const body = hullSlot(a.address, turning ?? shipSprite(a.status, shipClass(a)), HULL_BOX);
  const hull = h_flex().items_center()
    .when(a.status === "working" && !turning, (el) =>
      el.child(frames(div().text_color(c.status.working), ["  ∙░", " ∙░▒", "∙░▒▓", " ░▒▓", "  ▒▓"], 110)))
    .child(shell ? body.child(shieldField(a.address)) : body);

  if (a.status === "working") loop(hull, "top", { from: 0, to: 6, period: MOTION.ambient });
  if (a.status === "blocked") loop(hull, "left", { from: 0, to: 2, period: MOTION.shake, easing: "linear" });
  if (a.status === "idle") loop(hull, "top", { from: 0, to: 2, period: MOTION.ambient * 2 });

  return v_flex()
    .id(`ship-${a.address}`)
    .absolute()
    .left(spot.x)
    .top(spot.y)
    .transition("left", motion)
    .transition("top", motion)
    .opacity(1)
    .transition("opacity", DEPART_SHRINK)
    .items_start()
    .tooltip([
      peek ? `${callsign(a)} · ${name}: "${peek}"` : `${callsign(a)} · ${a.space_name} · ${name}`,
      pr ? prLine(pr) : null,
      context !== null ? `Context: ${context}% left before it auto-compacts` : null,
      stalledFor !== null ? stallLine(stalledFor) : null,
      shell ? `In the shell: ${shell}` : null,
      "double-click to go there, right-click for more",
    ].filter(Boolean).join(" · "))
    .on_hover((hovered, cx) => {
      if (hovered && onHover) onHover(a, cx);
    })
    .on_mouse_down("right", (_e, cx) => openShipMenu(cx, a))
    .on_click((event) => clickShip(event, a))
    .child(
      div().relative().p(2).border(1).border_color(selected ? c.interactive : "#00000000")
        .child(hull)
        .children(escorts(helpers))
        .when(a.status === "blocked", (el) => el.child(bubble(t, "HELP!", c.status.blocked, "urgent")))
        .when(a.status === "done", (el) => el.child(bubble(t, "DELIVERED!", c.status.done, "ambient")))
        .when(stalledFor !== null, (el) => el.child(stallLight(t, a.address, stalledFor)))
    )
    .when(plate !== "none", (el) => el.child(nameplate(t, plate === "callsign" ? callsign(a) : name, selected ? c.interactive : c.text, PLATE_W[plate] - 10)))
    .when((plate !== "none" && Boolean(pr)) || lowFuel(context), (el) => el.child(h_flex().items_end()
      .when(plate !== "none" && Boolean(pr), (row) => row.child(missionPips(t, pr)))
      .when(lowFuel(context), (row) => row.child(fuelGauge(t, context, plate)))));
}

// A cyan honeycomb shield around the hull while the agent runs a shell
// command. It rests for a while, then a bright band sweeps across it, one
// frame per ambient tick. Each ship starts its sweep at its own moment.
const SHIELD = { w: 72, h: 36, sweep: 6, rest: 18 };

function shieldFrame(address) {
  if (stillness()) return 0;
  const cycle = SHIELD.sweep + SHIELD.rest;
  const tick = Math.floor(Date.now() / AMBIENT_MS) + Math.floor(seeded(address, 7) * cycle);
  const i = tick % cycle;
  return i < SHIELD.sweep ? i + 1 : 0;
}

function shieldField(address) {
  return image(`mods/flotilla-map/shield-${shieldFrame(address)}.svg`).id(`shield-${address}`).absolute()
    .left((SHIP.w - SHIELD.w) / 2).top((SHIP.h - SHIELD.h) / 2).w(SHIELD.w).h(SHIELD.h);
}

// A fuel gauge for context left before auto-compact, shown under 50%: a
// 16x3 bar, neutral, then amber under 25% and red and pulsing under 10%.
const FUEL = { w: 16, h: 3, show: 50, amber: 25, red: 10 };

function lowFuel(context) {
  return context !== null && context < FUEL.show;
}

function fuelGauge(t, context, plate) {
  const c = colors(t);
  const color = context < FUEL.red ? c.status.blocked : context < FUEL.amber ? c.status.working : c.quiet;
  const fill = div().w(Math.max(1, Math.round((FUEL.w * context) / 100))).h(FUEL.h).bg(color);
  // Under a name it sits level with the middle of the pips' row; under a
  // bare hull, close to it.
  return div().flex_none().w(FUEL.w).h(FUEL.h).bg(c.frame).ml(SPACE.half)
    .mt(plate === "none" ? 1 : 5).mb(plate === "none" ? 0 : 2)
    .child(context < FUEL.red ? pulse(fill, "ambient") : fill);
}

// A dim amber light at the hull's upper right, steady, while a working
// ship's screen hasn't changed for STALL_MS.
function stallLine(ms) {
  return `No visible progress for ${Math.round(ms / 60000)}m · it may be stuck`;
}

function stallLight(t, address, ms) {
  return div().id(`stall-${address}`).absolute().top(3).right(3).size(5)
    .bg(colors(t).status.working).opacity(0.7).tooltip(stallLine(ms));
}

// A pull request beacon above a station: the PR's state, and a click opens
// it. A failing build pulses, since it needs you; the rest hold steady.
// A queued PR's tag says QUEUED in green, unless something holds it up.
function beaconTag(t, beacon) {
  const c = colors(t);
  const word = beaconWord(beacon);
  const color = beaconQueued(beacon) ? c.status.done : { review: c.quiet, running: c.status.working, failed: c.status.blocked, conflicts: c.status.blocked, changes: c.status.blocked, ready: c.status.done }[beacon.kind];
  const queue = beacon.queued ? ` · queued to merge (${beacon.queued.by}${beacon.queued.position ? `, position ${beacon.queued.position}` : ""})` : "";
  const tag = h_flex()
    .id(`beacon-${beacon.number}`)
    .absolute()
    .top(-BEACON_H)
    .left(0)
    .gap(SPACE.half)
    .items_center()
    .px(SPACE.half)
    .bg(c.plate)
    .border(1)
    .border_color(color)
    .text_color(color)
    .whitespace_nowrap()
    .hover((el) => el.border_color(c.interactive))
    .tooltip(beacon.kind === "failed" ? `Pull request #${beacon.number}${queue} · click for the failed checks` : `Pull request #${beacon.number}${queue} · click to open it`)
    // The station underneath selects its sector on click; this click is the PR's.
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      cx.stop_propagation();
      // A failed build opens TAD-OHW's CI report; any other state, the PR.
      if (beacon.kind === "failed") setShared(REPORT, { sector: beacon.sectorId, at: Date.now() });
      else openUrl(beacon.url);
    })
    .child(div().size(SPACE.one).flex_none().bg(color))
    .child(`#${beacon.number} ${word}`);
  // States that need you pulse; the rest hold steady.
  return ["failed", "conflicts", "changes"].includes(beacon.kind) ? pulse(tag, "ambient") : tag;
}

// The still starfield picture, drawn at its own size and clipped by the map,
// and how many live stars twinkle over it.
const SKY = { w: 2400, h: 1500 };
const TWINKLERS = 24;

// How long a crate click waits for its sector switch to land.
const CHANGES_WAIT_MS = 3000;

function showChanges() {
  command("layout.show", { id: "panel" });
  command("layout.select", { stack: "panel-body", child: "changes" });
}

// Crates stacked beside a station for its uncommitted changes. A click opens
// Herdr's Changes panel on that sector, which shows its folder's diff.
function cargoStack(load, sector, openChanges) {
  const count = crates(load.files);
  return v_flex()
    .id(`cargo-${sector.id}`)
    .absolute()
    .right(0)
    .bottom(NAMEPLATE_H)
    .gap(1)
    .cursor_pointer()
    .tooltip(`${load.files} uncommitted ${load.files === 1 ? "file" : "files"} · click to see the changes`)
    // The station underneath starts a drag on press and switches on click;
    // a click on the crates is theirs alone.
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      cx.stop_propagation();
      openChanges(sector);
    })
    .children(Array.from({ length: count }, () => image("mods/flotilla-map/crate.svg").w(CRATE.w).h(CRATE.h)));
}

// A courier's sprite by how long its request has waited.
const COURIER_SPRITES = { fresh: "courier", amber: "courier-amber", red: "courier-red" };

// The couriers docked beside L1LY, longest waiting first. Each opens its pull
// request on click. One waiting over a day turns amber, over two red and
// pulsing, and a bright dot above one means new commits since your review.
function couriers(t, list, dock) {
  const c = colors(t);
  const now = Date.now();
  const levelColor = { fresh: c.quiet, amber: c.status.working, red: c.status.blocked };
  const shown = list.slice(0, MAX_COURIERS);
  const extra = list.length - shown.length;
  const row = h_flex().gap(COURIER_GAP).items_center()
    .children(shown.map((pr) => {
      const waited = now - Date.parse(pr.requestedAt);
      const level = waitingLevel(waited);
      const sprite = image(`mods/flotilla-map/${COURIER_SPRITES[level]}.svg`).w(COURIER.w).h(COURIER.h);
      return div()
        .id(`courier-${pr.repo}-${pr.number}`)
        .relative()
        .cursor_pointer()
        .tooltip(`Review requested: ${pr.repo}#${pr.number} · ${pr.title} · from ${pr.author} · waiting ${waitingFor(waited)}${pr.updated ? " · new commits since your review" : ""} · click to open`)
        .on_click(() => openUrl(pr.url))
        .child(level === "red" ? pulse(sprite, "ambient") : sprite)
        .when(pr.updated, (el) => el.child(div().absolute().top(-5).right(2).size(4).bg(c.text)));
    }))
    .when(extra > 0, (el) => el.child(div().text_color(c.quiet).child(`+${extra}`)));
  const oldest = waitingLevel(now - Date.parse(list[0].requestedAt));
  const box = v_flex()
    .id("couriers")
    .absolute()
    .left(dock.x)
    .top(dock.y)
    .w(dock.w)
    .gap(SPACE.half)
    .when(dock.side === "left", (el) => el.items_end())
    .child(row)
    .child(div().px(SPACE.half).bg(c.plate).text_color(levelColor[oldest]).child(`${list.length} TO REVIEW`));
  return loop(box, "top", { from: dock.y, to: dock.y + 2, period: MOTION.ambient });
}

// A drift tag under a station's name plate: its branch is far behind the
// default branch, or merging the default branch in would conflict.
function driftLabel(t, sector, tag) {
  const c = colors(t);
  const color = tag.kind === "conflicts" ? c.status.blocked : c.status.working;
  return h_flex()
    .absolute()
    .top(STATION.h + NAMEPLATE_H + 2)
    .left(0)
    .right(0)
    .justify_center()
    .child(div()
      .id(`drift-${sector.id}`)
      .px(SPACE.half)
      .bg(c.plate)
      .border(1)
      .border_color(color)
      .text_color(color)
      .whitespace_nowrap()
      .tooltip(tag.tip)
      .child(tag.text));
}

// A red antenna light gets a pulsing halo behind it, so a sector that needs
// you shows across the map. The light is at (28.5, 3) on the station sprite
// as drawn, and the sprite sits ANTENNA_INSET in from the station's box.
const ANTENNA_INSET = 20;
const ANTENNA = { x: 28.5, y: 3 };
const HALO = { w: 22, h: 16 };

function antennaHalo(t) {
  const halo = div()
    .absolute()
    .left(ANTENNA_INSET + ANTENNA.x - HALO.w / 2)
    .top(ANTENNA.y - HALO.h / 2)
    .w(HALO.w)
    .h(HALO.h)
    .bg(`${colors(t).status.blocked}99`);
  return pulse(halo, "urgent");
}

// `drag` is the scene's dragging: pressing a station starts it, and a press
// that turned into a drag isn't also a click. `light` is the status its
// antenna shows.
function station(s, spot, t, beacon, load, drift, drag, light) {
  const c = colors(t);
  const tag = driftTag(drift);
  return v_flex()
    .id(`station-${s.id}`)
    .absolute()
    .left(spot.x - 20)
    .top(spot.y)
    .w(STATION.w + 40)
    .items_center()
    .tooltip(`Go to ${s.name} · drag to move · right-click for more`)
    .cursor_grab()
    .on_mouse_down("left", (e) => drag.start("station", s.id, e, spot))
    .on_click(() => {
      if (!drag.wasDrag()) command("space.select", { id: s.id });
    })
    .on_mouse_down("right", (_e, cx) => openSectorMenu(cx, s))
    .when(beaconShown(beacon), (el) => el.child(beaconTag(t, beacon)))
    // After the beacon, so its tag doesn't cover the halo.
    .when(light === "blocked", (el) => el.child(antennaHalo(t)))
    .when(Boolean(load?.files), (el) => el.child(cargoStack(load, s, drag.openChanges)))
    .child(image(`mods/flotilla-map/station-${light}.svg`).w(STATION.w).h(STATION.h))
    .child(nameplate(t, s.active ? `▸${s.name}` : s.name, s.active ? c.interactive : c.quiet, STATION.w + 40))
    .when(Boolean(tag), (el) => el.child(driftLabel(t, s, tag)));
}

// Where the k-th of n ships orbiting a collapsed station is, from the
// station's middle. The orbit turns once every ORBIT.ms, stepped with the
// ambient clock; `now` is 0 when motion rests. Ships on the near side pass
// left to right.
function orbitAt(k, n, now) {
  const angle = (2 * Math.PI * k) / n - (2 * Math.PI * (now % ORBIT.ms)) / ORBIT.ms;
  return { x: Math.round(ORBIT.rx * Math.cos(angle)), y: Math.round(ORBIT.ry * Math.sin(angle)) };
}

// Map spots for the ships of collapsed sectors, placed so a ship's hull
// center (see hullCenter) is its orbiter's middle. Links and departures
// start from there.
function orbitSpots(map, crew, now) {
  const spots = new Map();
  const bySector = new Map();
  for (const a of crew) bySector.set(a.space, [...(bySector.get(a.space) ?? []), a]);
  for (const [id, ships] of bySector) {
    const box = smallBox(map.small.get(id));
    const shown = ships.slice(0, MAX_ORBITERS);
    shown.forEach((a, k) => {
      const at = orbitAt(k, shown.length, now);
      spots.set(a.address, { x: box.x + SMALL.w / 2 + at.x - 2 - SHIP.w / 2, y: box.y + SMALL.cy + at.y - 2 - SHIP.h / 2 });
    });
  }
  return spots;
}

// A collapsed sector: a small station and its ships in a close orbit, the
// details in the tooltip. Clicks and drags work as on a full station; the
// ships take their own clicks. Ships on the far side of the orbit pass
// behind the station.
function smallStation(s, spot, t, { crew, beacon, load, drift, drag, light, selected, now }) {
  const c = colors(t);
  const box = smallBox(spot);
  const shown = crew.slice(0, MAX_ORBITERS);
  const orbiters = shown.map((a, k) => ({ a, at: orbitAt(k, shown.length, now) }));
  const orbiter = ({ a, at }) => div()
    .id(`orbiter-${a.address}`)
    .absolute()
    .left(SMALL.w / 2 + at.x - MINI_SHIP.w / 2 - 1)
    .top(SMALL.cy + at.y - MINI_SHIP.h / 2 - 1)
    .border(1)
    .border_color(a.address === selected ? c.interactive : "#00000000")
    .tooltip(`${callsign(a)} · ${label(a)} · click for a report, double-click to go there`)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_mouse_down("right", (_e, cx) => openShipMenu(cx, a))
    .on_click((event, cx) => {
      cx.stop_propagation();
      clickShip(event, a);
    })
    .child(image(`mods/flotilla-map/ship-mini-${SHIP_POSE[a.status]}.svg`).w(MINI_SHIP.w).h(MINI_SHIP.h));
  const files = load?.files ?? 0;
  const tag = driftTag(drift);
  const tip = [
    `${s.name} · collapsed`,
    crew.length ? `${crew.length} ${crew.length === 1 ? "ship" : "ships"} docked` : "no ships",
    files ? `${files} uncommitted ${files === 1 ? "file" : "files"}` : null,
    beaconShown(beacon) ? `PR #${beacon.number} ${beaconWord(beacon).toLowerCase()}` : null,
    tag ? (tag.kind === "conflicts" ? `merging ${drift.base} would conflict` : `${drift.behind} commits behind ${drift.base}`) : null,
    "click to go there, right-click for more",
  ].filter(Boolean).join(" · ");
  return div()
    .id(`station-${s.id}`)
    .absolute()
    .left(box.x)
    .top(box.y)
    .w(SMALL.w)
    .h(SMALL.h)
    .tooltip(tip)
    .cursor_grab()
    .on_mouse_down("left", (e) => drag.start("station", s.id, e, spot))
    .on_click(() => {
      if (!drag.wasDrag()) command("space.select", { id: s.id });
    })
    .on_mouse_down("right", (_e, cx) => openSectorMenu(cx, s))
    .children(orbiters.filter((o) => o.at.y < 0).map(orbiter))
    .child(image(`mods/flotilla-map/station-mini-${light}.svg`).absolute()
      .left(Math.round((SMALL.w - MINI.w) / 2)).top(SMALL.cy - MINI.h / 2).w(MINI.w).h(MINI.h))
    .children(orbiters.filter((o) => o.at.y >= 0).map(orbiter))
    .child(h_flex().absolute().left(0).right(0).top(SMALL.h - NAMEPLATE_H).justify_center()
      .child(nameplate(t, s.name, c.faint, SMALL.w)));
}

// Scenery behind everything: [art, left, top, width, height]. It all draws
// at the scenery strength so the ships and stations stand in front of it.
function backdrop(width, height) {
  return [
    ["nebula", -60, -30, 800, 400],
    ["planet-big", width - 150, height * 0.42, 208, 208],
    ["planet-gold", -30, height - 94, 164, 114],
    ["planet-teal", width * 0.4, height - 74, 96, 66],
    ["planet-violet", width - 96, 8, 72, 50],
    ["planet-ice", width * 0.27, height * 0.3, 54, 38],
    ["planet-red", width * 0.55, height * 0.07, 24, 24],
    ["planet-moon", width * 0.6, height * 0.44, 36, 36],
  ];
}

// Puffs: short-lived effects drawn once, then faded by a native transition
// (one frame at full strength, then the fade). A puff with `grow` also
// swells to that size as it fades, staying centered. A ship jumping away
// gets a warp streak as it breaks off, a longer one just before it vanishes,
// then a flash and a shockwave ring; a launch gets a flare on its pad.
const WARP_LEAD_MS = 800;

function puff(id, p) {
  const size = p.fading ? p.grow ?? p.size : p.size;
  const motion = { duration: p.fade, delay: p.delay, easing: "ease-out" };
  return image(`mods/flotilla-map/${p.sprite}.svg`)
    .id(`puff-${id}`)
    .absolute()
    .left(p.x - size / 2)
    .top(p.y - size / 2)
    .w(size)
    .h(size)
    .opacity(p.fading ? 0 : 1)
    .transition("opacity", motion)
    .transition("width", motion)
    .transition("height", motion)
    .transition("left", motion)
    .transition("top", motion);
}

// Where a ship's hull is centered, for a ship drawn at `spot`.
function hullCenter(spot) {
  return { x: spot.x + 2 + SHIP.w / 2, y: spot.y + 2 + SHIP.h / 2 };
}

// A move longer than this turns the ship to face where it's going.
const TURN_MIN = 40;

// How long a new ship sits on its station's pad before it flies to its berth.
const LAUNCH_PAD_MS = 300;

// The middle of a ship's home station, where new ships launch from.
function pad(map, a, height) {
  const home = map.stations.get(a.space) ?? map.small.get(a.space) ?? { x: 20, y: height / 2 };
  return { x: home.x + (STATION.w - SHIP.w) / 2, y: home.y + (STATION.h - SHIP.h) / 2 };
}

// A new mission: a random point on the map, well away from the ship's spot,
// then turned onto the nearest of the 30-degree headings art.py draws, so the
// ship's sprite and streaks point exactly where it flies.
function missionTarget(from, width, height) {
  const reach = Math.min(width, height) * 0.45;
  let to;
  for (let tries = 0; tries < 9; tries++) {
    to = { x: width * (0.06 + 0.86 * Math.random()), y: height * (0.08 + 0.78 * Math.random()) };
    if (Math.hypot(to.x - from.x, to.y - from.y) > reach) break;
  }
  const angle = (Math.round(Math.atan2(to.y - from.y, to.x - from.x) / (Math.PI / 6)) * Math.PI) / 6;
  // Shorten the trip along that heading until it ends on the map; clamping
  // instead would bend the angle.
  const inside = (p) => p.x >= 4 && p.x <= width - SHIP.w - 4 && p.y >= 4 && p.y <= height - SHIP.h - 4;
  let distance = Math.hypot(to.x - from.x, to.y - from.y);
  let point = { x: from.x + Math.cos(angle) * distance, y: from.y + Math.sin(angle) * distance };
  while (!inside(point) && distance > 40) {
    distance *= 0.85;
    point = { x: from.x + Math.cos(angle) * distance, y: from.y + Math.sin(angle) * distance };
  }
  return point;
}

// The heading nearest the direction of travel, in degrees clockwise on
// screen, as art.py names its files: it draws turned ships and warp streaks
// every 30 degrees.
function headingOf(from, to) {
  const degrees = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
  return String((((Math.round(degrees / 30) * 30) % 360) + 360) % 360).padStart(3, "0");
}


// Same element ids as the live ship, so GPUI animates from where it was:
// the hull swaps to the turned sprite and shrinks while the ship arcs to its
// mission point, fading as it goes.
function departingShip(address, { to, sprite }) {
  return v_flex()
    .id(`ship-${address}`)
    .absolute()
    .left(to.x)
    .top(to.y)
    .transition("left", DEPART_ALONG)
    .transition("top", DEPART_ALONG)
    .opacity(0.3)
    .transition("opacity", DEPART_SHRINK)
    .child(
      div().relative().p(2)
        .child(h_flex().items_center()
          .child(hullSlot(address, sprite, { w: 10, h: 7 }))));
}

function lattice(map) {
  return div()
    .id("lattice")
    .absolute()
    .left(map.lattice.x)
    .top(map.lattice.y)
    .opacity(scenery())
    .tooltip("The Lattice: a ring of mirror panels half built around a red dwarf. It has been under construction longer than anyone remembers.")
    .child(image("mods/flotilla-map/lattice.svg").w(LATTICE).h(LATTICE));
}

// Space traffic. Asteroids drift on native loops; now and then a comet
// crosses the map, started by the timer: one frame at its start point, then
// it glides across.
// The patrol drone scouts: it travels to an area of the map, then explores
// it for a while, hanging in place or drifting slowly to nearby spots, before
// heading off to the next area. The timer gives it each move a moment before
// the last one ends.
const DRONE = { w: 33, h: 18 };
const DRONE_SPEED = { travel: 45, explore: 14 };
const DRONE_AREA_MIN = 220;
const DRONE_STAY_MS = { min: 35000, spread: 35000 };
const DRONE_HOVER_MS = { min: 2500, spread: 4000 };
const DRONE_EXPLORE_RADIUS = 80;
const DRONE_TURN_EARLY_MS = 300;

function droneSpot(size) {
  return {
    x: 20 + Math.random() * Math.max(1, size.width - DRONE.w - 40),
    y: 40 + Math.random() * Math.max(1, size.height - DRONE.h - 80),
  };
}

function droneMove(from, to, speed, now, area) {
  const duration = (Math.hypot(to.x - from.x, to.y - from.y) / speed) * 1000;
  return { ...to, from: { x: from.x, y: from.y }, start: now, duration, until: now + duration, area };
}

// Where something gliding from `from` to `to` is now, `progress` of the way
// there (0 to 1), on whole pixels. The ambient clock redraws it each frame.
function along(from, to, progress, eased) {
  const p = Math.min(1, Math.max(0, progress));
  const k = eased ? 0.5 - 0.5 * Math.cos(Math.PI * p) : p;
  return { x: Math.round(from.x + (to.x - from.x) * k), y: Math.round(from.y + (to.y - from.y) * k) };
}

function nextDroneLeg(d, size, now) {
  if (!d) {
    const spot = droneSpot(size);
    return { ...spot, from: spot, start: now, duration: 0, until: now, area: { ...spot, leaveAt: now + DRONE_STAY_MS.min + Math.random() * DRONE_STAY_MS.spread } };
  }
  // Time to move on: a new area well away from this one.
  if (now >= d.area.leaveAt) {
    let to = droneSpot(size);
    for (let tries = 0; tries < 8 && Math.hypot(to.x - d.x, to.y - d.y) < DRONE_AREA_MIN; tries++) to = droneSpot(size);
    const leg = droneMove(d, to, DRONE_SPEED.travel, now, null);
    return { ...leg, area: { ...to, leaveAt: leg.until + DRONE_STAY_MS.min + Math.random() * DRONE_STAY_MS.spread } };
  }
  // Exploring: hang in place for a few seconds, or drift to a nearby spot.
  if (Math.random() < 0.5) {
    const hover = DRONE_HOVER_MS.min + Math.random() * DRONE_HOVER_MS.spread;
    return { x: d.x, y: d.y, from: { x: d.x, y: d.y }, start: now, duration: 0, until: now + hover, area: d.area };
  }
  const angle = Math.random() * Math.PI * 2;
  const reach = 20 + Math.random() * (DRONE_EXPLORE_RADIUS - 20);
  const to = {
    x: Math.max(20, Math.min(size.width - DRONE.w - 20, d.area.x + Math.cos(angle) * reach)),
    y: Math.max(40, Math.min(size.height - DRONE.h - 40, d.area.y + Math.sin(angle) * reach)),
  };
  return droneMove(d, to, DRONE_SPEED.explore, now, d.area);
}

function drone(d) {
  const hover = loop(div().relative().child(image("mods/flotilla-map/drone.svg").w(DRONE.w).h(DRONE.h)),
    "top", { from: 0, to: 3, period: MOTION.ambient });
  const at = d.duration ? along(d.from, d, (Date.now() - d.start) / d.duration, true) : d;
  return div()
    .id("patrol-drone")
    .absolute()
    .left(at.x)
    .top(at.y)
    .opacity(scenery())
    .child(hover);
}

const COMET_MS = 9000;
const COMET_GAP_MS = { min: 18000, spread: 27000 };

function newComet(id, { width, height }) {
  const rightward = Math.random() < 0.5;
  const y = height * (0.05 + 0.45 * Math.random());
  return {
    id,
    sprite: rightward ? "comet-right" : "comet-left",
    from: { x: rightward ? -70 : width + 10, y },
    to: { x: rightward ? width + 10 : -70, y: y + height * (0.08 + 0.2 * Math.random()) },
    flying: false,
    at: Date.now(),
  };
}

function comet(c) {
  const spot = c.flying ? along(c.from, c.to, (Date.now() - c.at) / COMET_MS, false) : c.from;
  return div()
    .id(`comet-${c.id}`)
    .absolute()
    .left(spot.x)
    .top(spot.y)
    .opacity(scenery())
    .child(image(`mods/flotilla-map/${c.sprite}.svg`).w(60).h(18));
}

// Each drifter: [art, size, left from/to, top from/to, periods]. Held still,
// a drifter waits at its starting point.
function drifters(width, height) {
  return [
    ["asteroid-a", 27, 27, [0.17, 0.23], [0.15, 0.2], [46000, 31000]],
    ["asteroid-b", 20, 20, [0.52, 0.57], [0.74, 0.79], [38000, 27000]],
  ].map(([art, w, h, [x1, x2], [y1, y2], [px, py]]) => {
    const drifter = image(`mods/flotilla-map/${art}.svg`).absolute().left(width * x1).top(height * y1).w(w).h(h).opacity(scenery());
    const across = loop(drifter, "left", { from: width * x1, to: width * x2, period: px });
    return py ? loop(across, "top", { from: height * y1, to: height * y2, period: py }) : across;
  });
}

// Relationships between ships (see links.js): thin dotted lines from hull
// center to hull center, drawn under everything but the scenery so they
// never cover a ship, station or name. Their tags are drawn above the ships,
// so they're always readable. A tag is sized by its length, since the pixel
// font is 8px a character.
const LINK_DOT = 2;
// Formation dots are a little bigger and stronger, so a ticket's chain shows
// against the starfield.
const FORMATION_DOT = 3;
// Where along a collision line its tag may sit, nearest the middle first.
const TAG_STOPS = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8];
const COMMS_DOT = 4;
const COMMS_QUOTE_CHARS = 30;
// A burst of messages still leaves only a few lines on the map.
const COMMS_LINES = 3;

function linkDot(p, color, size = LINK_DOT) {
  return div().absolute().left(p.x - size / 2).top(p.y - size / 2).size(size).bg(color);
}

function tagWidth(text) {
  return text.length * 8 + 2 * SPACE.half;
}

function linkTag(t, id, text, color, spot, tip) {
  return div().id(id).absolute().left(spot.x).top(spot.y).px(SPACE.half).bg(colors(t).plate).text_color(color)
    .whitespace_nowrap().tooltip(tip).child(text);
}

// Ships on one ticket: a faint dotted chain, left to right, and the ticket's
// tag beside the first ship (above it when there's no room on its left).
function formationLinks(t, groups, nameOf) {
  const c = colors(t);
  return groups.flatMap((g) => {
    const centers = g.ships.map((s) => hullCenter(s.spot));
    const dots = centers.slice(1).flatMap((to, i) => dotsBetween(centers[i], to)).map((p) => linkDot(p, c.quiet, FORMATION_DOT));
    const text = `#${g.key}`;
    const first = g.ships[0].spot;
    const left = first.x - tagWidth(text) - SPACE.half;
    const spot = left >= 0 ? { x: left, y: first.y + 2 } : { x: first.x, y: first.y - NAMEPLATE_H };
    const tip = `Ticket #${g.key} · ${g.ships.length} ships: ${g.ships.map((s) => nameOf(s.address)).join(", ")}`;
    return { lines: dots, tags: [linkTag(t, `formation-${g.key}`, text, c.quiet, spot, tip)] };
  });
}

// Two ships changing the same files: a red dotted line that pulses slowly,
// with how many files at its middle.
function collisionLinks(t, list, drawn, nameOf, taken) {
  const c = colors(t);
  return list.flatMap((x) => {
    const [a, b] = x.ships.map((address) => drawn.get(address));
    if (!a || !b) return [];
    const from = hullCenter(a);
    const to = hullCenter(b);
    const dots = dotsBetween(from, to).map((p) => pulse(linkDot(p, `${c.status.blocked}b3`), "ambient"));
    const text = `⚠ ${x.count} ${x.count === 1 ? "file" : "files"}`;
    const w = tagWidth(text);
    const at = (k) => ({ x: Math.round(from.x + (to.x - from.x) * k - w / 2), y: Math.round(from.y + (to.y - from.y) * k - 10) });
    const clear = (spot) => !taken.some((box) => overlaps({ x: spot.x, y: spot.y, w, h: NAMEPLATE_H }, box));
    const mid = TAG_STOPS.map(at).find(clear) ?? at(0.5);
    const more = x.count > 5 ? ` and ${x.count - 5} more` : "";
    const tip = `${nameOf(x.ships[0])} and ${nameOf(x.ships[1])} both changed ${x.files.slice(0, 5).join(", ")}${more}`;
    return [{ lines: dots, tags: [linkTag(t, `collision-${x.ships.join("-")}`, text, c.status.blocked, mid, tip)] }];
  });
}

// Messages between ships: a bright dot flies from sender to receiver, then a
// faint dotted line stays a while so a glance later still shows who talked.
// One line per pair, for its newest message, and only the newest few pairs.
// Held still, there's no dot and the line shows at once.
function commsLinks(t, list, drawn, nameOf, now) {
  const c = colors(t);
  const still = stillness();
  const lines = new Map();
  const flying = [];
  for (const m of list) {
    const age = now - m.at;
    const from = drawn.get(m.from);
    const to = drawn.get(m.to);
    if (!from || !to || m.from === m.to || age < 0 || age > COMMS_TRAVEL_MS + COMMS_LINGER_MS) continue;
    if (age < COMMS_TRAVEL_MS && !still) {
      const p = travelPoint(hullCenter(from), hullCenter(to), age);
      flying.push(div().absolute().left(p.x - COMMS_DOT / 2).top(p.y - COMMS_DOT / 2).size(COMMS_DOT).bg(c.text));
    } else {
      lines.set([m.from, m.to].sort().join("-"), m);
    }
  }
  const quiet = `${c.quiet}80`;
  const newest = [...lines].sort(([, x], [, y]) => y.at - x.at).slice(0, COMMS_LINES);
  const lingering = newest.flatMap(([pair, m]) => {
    const quote = m.text.length > COMMS_QUOTE_CHARS ? `${m.text.slice(0, COMMS_QUOTE_CHARS - 1).trimEnd()}…` : m.text;
    const tip = `${nameOf(m.from)} → ${nameOf(m.to)}: "${quote}"`;
    // Each dot sits in a small box that shows the tooltip, so the line is
    // easy to hover.
    return dotsBetween(hullCenter(drawn.get(m.from)), hullCenter(drawn.get(m.to))).map((p, i) =>
      div().id(`comms-${pair}-${i}`).absolute().left(p.x - 4).top(p.y - 4).size(8).tooltip(tip)
        .child(div().absolute().left(3).top(3).size(LINK_DOT).bg(quiet)));
  });
  return { lines: [...lingering, ...flying], tags: [] };
}

// Red alert: the map's edge pulses slowly for a few seconds when an agent
// first gets blocked, then settles to a faint red frame until it's cleared.
const ALERT_PULSE_MS = 6000;

function alertFrame(t, settled) {
  const frame = div().absolute().left(0).top(0).size_full().border(2).border_color(colors(t).status.blocked);
  return settled ? frame.opacity(0.25) : loop(frame.opacity(0.25), "opacity", { from: 0.15, to: 0.7, period: MOTION.ambient / 2 });
}

// A slim banner across the top of the map while CI fails on a repo's default
// branch, above L1LY and the stations. Several red repos share one line.
// Clicking it opens the first one's failed run.
// The failed runs you've dismissed from the banner, newest last. Kept in
// shared state so a restart doesn't bring them back.
const MAINCI_DISMISSED_KEY = "flotilla.main-ci-dismissed";
const DISMISSED_KEPT = 20;

function dismissMainCi(red) {
  const before = shared(MAINCI_DISMISSED_KEY) ?? [];
  setShared(MAINCI_DISMISSED_KEY, [...before, ...red.map((ci) => ci.url)].slice(-DISMISSED_KEPT));
}

function mainCiBanner(t, red, width) {
  const c = colors(t);
  const [first, ...rest] = red;
  const more = rest.length ? ` · +${rest.length} more ${rest.length === 1 ? "repo" : "repos"}` : "";
  const message = div()
    .id("flotilla-main-ci-run")
    .flex_1()
    .min_w(0)
    .truncate()
    .cursor_pointer()
    .tooltip(`CI failed on ${red.map((ci) => `${ci.branch} in ${ci.repo}`).join(", ")} · click to open the failed run`)
    .on_click((_e, cx) => {
      cx.stop_propagation();
      openUrl(first.url);
    })
    .child(`⚠ ${first.branch} is red in ${first.repo} · CI failed: ${first.failed.join(", ")}${more}`);
  const close = div()
    .id("flotilla-main-ci-dismiss")
    .px(SPACE.half)
    .flex_none()
    .text_color(c.quiet)
    .hover((el) => el.text_color(c.interactive))
    .tooltip("Dismiss until another run fails")
    .on_click((_e, cx) => {
      cx.stop_propagation();
      dismissMainCi(red);
    })
    .child("×");
  return pulse(h_flex()
    .id("flotilla-main-ci")
    .absolute()
    .left(SPACE.one)
    .top(SPACE.half)
    .w(width - SPACE.two)
    .items_center()
    .gap(SPACE.half)
    .pl(SPACE.half)
    .bg(c.plate)
    .border(1)
    .border_color(c.status.blocked)
    .text_color(c.status.blocked)
    .hover((el) => el.border_color(c.interactive))
    // A station dragged up under the banner stays put; the clicks are the banner's.
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .child(message)
    .child(close), "ambient");
}

export class Scene {
  constructor(cx) {
    this.size = { width: 900, height: 400 };
    // Where each ship's berth was last frame (null until the first render, so
    // ships already flying at startup don't all launch), ships waiting on
    // their station's pad, and ships whose agent is gone that are flying off.
    this.lastSpots = null;
    this.classes = new Map();
    // The latest line of each agent hovered recently: { text, at }.
    this.peeks = new Map();
    // Dragging a station or L1LY: { kind, id, from, start, at, moved }.
    this.drag = null;
    this.dragEndedAt = 0;
    this.dragApi = {
      start: (kind, id, event, spot) => {
        this.drag = { kind, id, from: event.position, start: spot, at: spot, moved: false };
      },
      // A click right after a drag ended (or during one) belongs to the drag.
      wasDrag: () => Boolean(this.drag?.moved) || Date.now() - this.dragEndedAt < 300,
      // The Changes panel shows the active sector's folder, and opening it
      // while the switch is still landing leaves it closed. So it opens
      // right away on the active sector, or once the switch to another lands.
      openChanges: (sector) => {
        if (sectorsNow().find((s) => s.active)?.id === sector.id) {
          showChanges();
          return;
        }
        this.changesFor = { id: sector.id, until: Date.now() + CHANGES_WAIT_MS };
        command("space.select", { id: sector.id });
      },
    };
    // The ambient clock: redraw a frame of stepped motion while the window is
    // on screen and something should be moving, which includes a red alert's
    // pulse while Herdr is in the background.
    cx.timer.every(AMBIENT_MS, (cx) => {
      if (!visible() || checking()) return;
      if (stillness() && !fleetNow().some((a) => a.status === "blocked")) return;
      cx.notify();
    });
    this.changesFor = null;
    cx.timer.every(100, () => {
      if (!this.changesFor) return;
      if (Date.now() > this.changesFor.until) {
        this.changesFor = null;
        return;
      }
      if (sectorsNow().find((s) => s.active)?.id !== this.changesFor.id) return;
      this.changesFor = null;
      showChanges();
    });
    this.launching = new Map();
    this.departing = new Map();
    this.comet = null;
    this.comets = 0;
    // The patrol drone's current leg: where it's heading, how long the leg
    // takes and when it gets there.
    this.drone = null;
    this.nextCometAt = Date.now() + 8000;
    this.alertSince = null;
    this.alertSettled = false;
    // Where each ship was drawn last frame, and ships mid-flight showing their
    // heading sprite. Helpers seen last frame, and ones flying home.
    this.drawn = new Map();
    this.turning = new Map();
    this.lastHelpers = new Map();
    this.returning = new Map();
    this.demoPhase = null;
    // When each quiet sector went quiet, and which were collapsed last frame
    // (null before the first), so ships launch again when theirs opens.
    // Sectors collapsed before a restart stay collapsed while still quiet.
    this.quietSince = Object.fromEntries((shared(COLLAPSED_KEY) ?? []).map((id) => [id, Date.now() - QUIET_MS]));
    this.lastCollapsed = null;
    this.puffs = new Map();
    this.puffCount = 0;
    // Pull request beacons, while the window is on screen and the real fleet
    // shows. They share the PR cache with ships, so each pass only asks
    // GitHub about PRs that are due.
    this.polling = false;
    this.pollBeacons(cx);
    cx.timer.every(PRS_POLL_MS, (cx) => this.pollBeacons(cx));
    this.pollCargo(cx);
    cx.timer.every(CARGO_POLL_MS, (cx) => this.pollCargo(cx));
    this.pollCollisions(cx);
    cx.timer.every(COLLISIONS_POLL_MS, (cx) => this.pollCollisions(cx));
    this.pollDrift(cx);
    this.pollPrs(cx);
    cx.timer.every(PRS_POLL_MS, (cx) => this.pollPrs(cx));
    cx.timer.every(DRIFT_POLL_MS, (cx) => this.pollDrift(cx));
    this.pollReviews(cx);
    cx.timer.every(REVIEWS_POLL_MS, (cx) => this.pollReviews(cx));
    this.pollInbox(cx);
    cx.timer.every(INBOX_POLL_MS, (cx) => this.pollInbox(cx));
    this.pollMainCi(cx);
    cx.timer.every(MAINCI_POLL_MS, (cx) => this.pollMainCi(cx));
    this.screens = new Map();
    this.comms = { feed: [], seen: new Map() };
    cx.timer.every(SCREEN_POLL_MS, (cx) => this.pollScreens(cx));
    // Ships always move on through launches, turns and departures, so none
    // waits on a pad while the window is hidden. Only the decoration (demo
    // phases, comets, the alert pulse) waits for the window to be on screen.
    cx.timer.every(400, (cx) => {
      const now = Date.now();
      const onScreen = visible();
      let changed = false;
      // Focus came or went: redraw once so ambient loops start or stop.
      if (stillness() !== this.resting) {
        this.resting = stillness();
        changed = true;
      }
      // The demo fleet changes with its phase; sharing the phase redraws
      // every role at once.
      if (onScreen && demoOn() && phase(now) !== this.demoPhase) {
        this.demoPhase = phase(now);
        setShared(PHASE_KEY, this.demoPhase);
      }
      for (const [address, turn] of this.turning) {
        if (now - turn.at > FLY.duration) {
          this.turning.delete(address);
          changed = true;
        }
      }
      for (const [address, ghost] of this.returning) {
        if (!ghost.flying) {
          this.returning.set(address, { ...ghost, flying: true, at: now });
          changed = true;
        } else if (now - ghost.at > FLY.duration + 300) {
          this.returning.delete(address);
          changed = true;
        }
      }
      for (const [address, at] of this.launching) {
        if (now - at > LAUNCH_PAD_MS) {
          const pad = this.drawn.get(address);
          if (pad) this.addPuff("flare", hullCenter(pad), 26, { fade: 700 });
          this.launching.delete(address);
          changed = true;
        }
      }
      for (const [address, ghost] of this.departing) {
        const age = now - ghost.at;
        if (!ghost.streaked && age > DEPART_MS - WARP_LEAD_MS) {
          // The jump: a long streak behind the ship along its heading.
          this.addPuff(`warp-${ghost.heading}`, hullCenter(ghost.to), 190, { fade: 800 });
          this.departing.set(address, { ...ghost, streaked: true });
          changed = true;
        } else if (!ghost.flashed && age > DEPART_MS - 350) {
          const gone = hullCenter(ghost.to);
          this.addPuff("flash", gone, 48, { fade: 600 });
          this.addPuff("ring", gone, 16, { fade: 800, grow: 140 });
          this.departing.set(address, { ...ghost, flashed: true });
          changed = true;
        } else if (age > DEPART_MS + 300) {
          this.departing.delete(address);
          changed = true;
        }
      }
      for (const [id, p] of this.puffs) {
        // A puff made during this tick is drawn once at full strength before
        // its fade starts on the next.
        if (!p.fading && p.at >= now) continue;
        if (!p.fading) {
          this.puffs.set(id, { ...p, fading: true });
          changed = true;
        } else if (now - p.at > p.delay + p.fade + 400) {
          this.puffs.delete(id);
          changed = true;
        }
      }
      if (!onScreen) {
        if (changed) cx.notify();
        return;
      }
      // A sector that has been quiet long enough collapses even when nothing
      // else redraws the map. A change is shared, which redraws it.
      this.updateCollapse(fleetNow(), sectorsNow(), beaconsNow(), prsNow());
      if (trafficOn() && !stillness() && (!this.drone || now >= this.drone.until - DRONE_TURN_EARLY_MS)) {
        this.drone = nextDroneLeg(this.drone, this.size, now);
        changed = true;
      }
      if (this.comet && !this.comet.flying) {
        this.comet = { ...this.comet, flying: true, at: now };
        changed = true;
      } else if (this.comet && now - this.comet.at > COMET_MS + 600) {
        this.comet = null;
        this.nextCometAt = now + COMET_GAP_MS.min + Math.random() * COMET_GAP_MS.spread;
        changed = true;
      } else if (!this.comet && now >= this.nextCometAt) {
        this.comets += 1;
        this.comet = newComet(this.comets, this.size);
        changed = true;
      }
      if (this.alertSince && !this.alertSettled && now - this.alertSince > ALERT_PULSE_MS) {
        this.alertSettled = true;
        changed = true;
      }
      if (changed) cx.notify();
    });
  }

  // Works out which sectors are collapsed (see collapse.js) and shares it,
  // and the menu's choices that still apply, only when they change.
  updateCollapse(fleet, sectors, beacons, prs) {
    const choices = shared(COLLAPSE_CHOICES_KEY) ?? {};
    const found = collapsing({ sectors, fleet, beacons, prs, choices, quietSince: this.quietSince, activeBefore: this.activeBefore, now: Date.now(), wait: demoOn() ? 0 : QUIET_MS });
    this.quietSince = found.quietSince;
    this.activeBefore = sectors.find((s) => s.active)?.id ?? null;
    if (JSON.stringify(found.choices) !== JSON.stringify(choices)) setShared(COLLAPSE_CHOICES_KEY, found.choices);
    if (JSON.stringify(found.collapsed) !== JSON.stringify(shared(COLLAPSED_KEY) ?? [])) setShared(COLLAPSED_KEY, found.collapsed);
    return new Set(found.collapsed);
  }

  // A new ship waits on its station's pad for a moment, so its first frame
  // has a position to fly from. A ship whose agent just went away gets a
  // mission point and heading once, when it leaves, and is drawn by
  // departingShip until it has flown off.
  trackArrivalsAndDepartures(spots, width, height) {
    const now = Date.now();
    if (this.lastSpots) {
      for (const address of spots.keys()) {
        if (!this.lastSpots.has(address)) this.launching.set(address, now);
      }
      for (const [address, from] of this.lastSpots) {
        if (spots.has(address) || this.departing.has(address)) continue;
        const to = missionTarget(from, width, height);
        const heading = headingOf(from, to);
        this.departing.set(address, { at: now, to, heading, sprite: departSprite(this.classes.get(address) ?? "dart", heading) });
        // Breaking away: a short streak flares out behind it.
        this.addPuff(`warp-${heading}`, hullCenter(from), 90, { fade: 650 });
      }
    }
    for (const address of spots.keys()) this.departing.delete(address);
    this.lastSpots = spots;
  }

  // One read of each agent's screen per poll feeds helpers, fuel, stalls and
  // comms. Working agents are read every poll, the rest once a minute.
  // `this.screens` keeps, per ship, when it was last read, its last context
  // and its cleaned screen's hash with when that last changed. Each key is
  // shared only when it changes.
  pollScreens(cx) {
    if (checking() || this.readingScreens || !visible() || demoOn()) return;
    this.readingScreens = true;
    cx.spawn(async () => {
      const now = Date.now();
      const fleet = fleetNow();
      const helpers = {};
      const messages = [];
      for (const a of fleet) {
        const working = a.status === "working";
        const last = this.screens.get(a.address);
        if (!working && last && now - last.readAt < RESTING_READ_MS) {
          // Stall timing starts over when it next works.
          this.screens.set(a.address, { ...last, shell: null, hash: null });
          continue;
        }
        const text = await readScreen(a.address);
        if (text === null) continue;
        if (working) {
          const list = subagentsFrom(text);
          if (list.length) helpers[a.address] = list;
        }
        const hash = working ? screenHash(cleanScreen(text)) : null;
        const same = working && last?.hash === hash;
        this.screens.set(a.address, { readAt: now, context: contextLeft(text), shell: working ? shellCommand(text) : null, hash, changedAt: same ? last.changedAt : now });
        // Messages already on screen at the first read may be old.
        messages.push(...messagesFrom(text, a.address).map((m) => ({ ...m, baseline: !last })));
      }
      const live = new Set(fleet.map((a) => a.address));
      const health = {};
      for (const [address, screen] of this.screens) {
        if (!live.has(address)) {
          this.screens.delete(address);
          continue;
        }
        const quiet = screen.hash === null ? 0 : now - screen.changedAt;
        health[address] = { context: screen.context, stalledFor: quiet >= STALL_MS ? Math.floor(quiet / 60000) * 60000 : null, shell: screen.shell ?? null };
      }
      this.comms.feed = mergeComms(this.comms.feed, this.comms.seen, messages, now);
      if (JSON.stringify(helpers) !== JSON.stringify(shared(SUBAGENTS_KEY) ?? {})) setShared(SUBAGENTS_KEY, helpers);
      if (JSON.stringify(health) !== JSON.stringify(shared(SCREENS_KEY) ?? {})) setShared(SCREENS_KEY, health);
      if (JSON.stringify(this.comms.feed) !== JSON.stringify(shared(COMMS_KEY) ?? [])) setShared(COMMS_KEY, this.comms.feed);
      this.readingScreens = false;
    });
  }

  // Two quick `git` calls per local sector. Shared only when it changes.
  pollCargo(cx) {
    if (checking() || this.loadingCargo || !visible() || demoOn()) return;
    this.loadingCargo = true;
    cx.spawn(async () => {
      const cargo = {};
      for (const s of sectorsNow()) {
        if (s.machine || !s.folder) continue;
        const load = await fetchCargo(s);
        if (load) cargo[s.id] = { ...load, sector: s.name };
      }
      if (JSON.stringify(cargo) !== JSON.stringify(shared(CARGO_KEY) ?? {})) setShared(CARGO_KEY, cargo);
      this.loadingCargo = false;
    });
  }

  // Which checkout each ship's folder is in, and the files changed in each
  // checkout with changes: up to three `git` calls per folder. Shared only
  // when it changes, and the first list is shared even when it's empty, so
  // TAD-OHW knows it has arrived.
  pollCollisions(cx) {
    if (checking() || this.loadingCollisions || !visible() || demoOn()) return;
    this.loadingCollisions = true;
    cx.spawn(async () => {
      const where = new Map(panes().filter((p) => p.terminal).map((p) => [p.pane, p]));
      const checkouts = new Map();
      const folders = new Map();
      for (const a of fleetNow()) {
        const cwd = where.get(a.pane)?.cwd;
        if (!cwd) continue;
        if (!checkouts.has(cwd)) checkouts.set(cwd, await fetchCheckout(cwd));
        const checkout = checkouts.get(cwd);
        if (!checkout) continue;
        if (!folders.has(checkout.top)) {
          const files = await fetchChangedPaths(checkout);
          folders.set(checkout.top, files?.length ? { top: checkout.top, repo: await fetchRepoKey(checkout), files, ships: [] } : null);
        }
        folders.get(checkout.top)?.ships.push(a.address);
      }
      const found = collisionsAmong([...folders.values()].filter(Boolean));
      if (JSON.stringify(found) !== JSON.stringify(shared(COLLISIONS_KEY))) setShared(COLLISIONS_KEY, found);
      this.loadingCollisions = false;
    });
  }

  // Up to five `git` calls per local sector on a branch. Shared only when it
  // changes.
  // One `gh pr view` per folder and branch the ships are on, found from each
  // agent's pane. Shared by ship, and only when something changed.
  pollPrs(cx) {
    if (checking() || this.loadingPrs || !visible() || demoOn()) return;
    this.loadingPrs = true;
    cx.spawn(async () => {
      const where = new Map(panes().filter((p) => p.terminal).map((p) => [p.pane, p]));
      const asked = new Map();
      const prs = {};
      for (const a of fleetNow()) {
        const pane = where.get(a.pane);
        if (!pane?.cwd || !hasOwnPr(pane.branch)) continue;
        const key = `${pane.cwd}\n${pane.branch}`;
        if (!asked.has(key)) asked.set(key, await fetchPr(pane.cwd, pane.branch));
        if (asked.get(key)) prs[a.address] = asked.get(key);
      }
      if (JSON.stringify(prs) !== JSON.stringify(shared(PRS_KEY) ?? {})) setShared(PRS_KEY, prs);
      this.loadingPrs = false;
    });
  }

  pollDrift(cx) {
    if (checking() || this.loadingDrift || !visible() || demoOn()) return;
    this.loadingDrift = true;
    cx.spawn(async () => {
      const drift = {};
      for (const s of sectorsNow()) {
        if (s.machine || !s.folder || !s.branch) continue;
        const found = await fetchDrift(s);
        if (found) drift[s.id] = { ...found, sector: s.name };
      }
      if (JSON.stringify(drift) !== JSON.stringify(shared(DRIFT_KEY) ?? {})) setShared(DRIFT_KEY, drift);
      this.loadingDrift = false;
    });
  }

  // One `gh` call for the pull requests waiting on your review, plus a couple
  // per request for when your review was asked and whether there are new
  // commits, cached in reviews.js. A failed call keeps the list from before. Shared only when it changes, and the first
  // list is shared even when it's empty, so TAD-OHW knows it has arrived.
  pollReviews(cx) {
    if (checking() || this.loadingReviews || !visible() || demoOn()) return;
    this.loadingReviews = true;
    cx.spawn(async () => {
      const list = await fetchReviews();
      if (list && JSON.stringify(list) !== JSON.stringify(shared(REVIEWS_KEY))) setShared(REVIEWS_KEY, list);
      this.loadingReviews = false;
    });
  }

  // One `gh` call for your unread GitHub notifications. A failed call keeps
  // the list from before. Shared only when it changes, and the first list is
  // shared even when it's empty, so TAD-OHW knows it has arrived.
  // Notifications are the trigger for the rest: one that changed marks its
  // PR due for a fresh look, and a review request refreshes the couriers at
  // once. Checks where nothing changed are free (see github.js). The first
  // list only sets what's been seen.
  pollInbox(cx) {
    if (checking() || this.loadingInbox || !visible() || demoOn()) return;
    this.loadingInbox = true;
    cx.spawn(async (cx) => {
      const read = await fetchNotifications();
      if (read?.changed) {
        const list = inboxFrom(read.all);
        if (JSON.stringify(list) !== JSON.stringify(shared(INBOX_KEY))) setShared(INBOX_KEY, list);
        const seen = this.notified;
        this.notified = new Map(read.all.map((n) => [n.id, n.updatedAt]));
        const moved = seen ? read.all.filter((n) => seen.get(n.id) !== n.updatedAt) : [];
        for (const n of moved) if (n.type === "PullRequest") markPrDue(n.url);
        if (moved.some((n) => n.reason === "review_requested")) this.pollReviews(cx);
      }
      setShared("flotilla.github-usage", githubUsage());
      this.loadingInbox = false;
    });
  }

  // One `gh run list` per repo the local sectors are in, however many
  // sectors share it. A repo whose call failed keeps its state from before.
  // Shared only when it changes, and the first map is shared even when it's
  // empty, so TAD-OHW knows it has arrived.
  pollMainCi(cx) {
    if (checking() || this.loadingMainCi || !visible() || demoOn()) return;
    this.loadingMainCi = true;
    cx.spawn(async () => {
      const before = shared(MAINCI_KEY) ?? {};
      const found = {};
      const asked = new Set();
      for (const s of sectorsNow()) {
        if (s.machine || !s.folder) continue;
        const repo = await fetchRepo(s);
        if (!repo || asked.has(repo.key)) continue;
        asked.add(repo.key);
        const ci = await fetchMainCi(s);
        if (ci) found[repo.key] = { ...ci, repo: repo.name };
        else if (before[repo.key]) found[repo.key] = before[repo.key];
      }
      if (JSON.stringify(found) !== JSON.stringify(shared(MAINCI_KEY))) setShared(MAINCI_KEY, found);
      this.loadingMainCi = false;
    });
  }

  // One `gh` call per local sector on a branch. Beacons are only shared when
  // they change, since sharing redraws every role.
  pollBeacons(cx) {
    if (checking() || this.polling || !visible() || demoOn()) return;
    this.polling = true;
    cx.spawn(async () => {
      const beacons = {};
      for (const s of sectorsNow()) {
        if (s.machine || !s.branch) continue;
        const beacon = await fetchBeacon(s, prFor, mergeQueueSpot);
        if (beacon) beacons[s.id] = { ...beacon, sector: s.name, sectorId: s.id };
      }
      if (JSON.stringify(beacons) !== JSON.stringify(shared(BEACONS_KEY) ?? {})) setShared(BEACONS_KEY, beacons);
      this.polling = false;
    });
  }

  // Reads a hovered ship's agent screen for its tooltip, unless it was read
  // in the last PEEK_FRESH_MS.
  fetchPeek(a, cx) {
    const now = Date.now();
    const cached = this.peeks.get(a.address);
    if (cached && (cached.pending || now - cached.at < PEEK_FRESH_MS)) return;
    if (a.demo) {
      this.peeks.set(a.address, { text: peekLine(DEMO_TRANSMISSION[0].text), at: now });
      cx.notify();
      return;
    }
    this.peeks.set(a.address, { ...cached, pending: true });
    cx.spawn(async (cx) => {
      const read = await hc(["read", a.address, "--lines", "40"]).catch(() => null);
      const latest = read && read.code === 0 ? transmission(read.stdout)[0] : null;
      this.peeks.set(a.address, { text: latest ? peekLine(latest.text) : null, at: Date.now() });
      cx.notify();
    });
  }

  // Moves what's being dragged with the pointer. Event positions are in
  // window px, map positions in zoom-1 px. A move with the button already up
  // (released outside the map) ends the drag.
  moveDrag(event, cx) {
    if (!this.drag) return;
    if (event.pressed_button !== "left") {
      this.endDrag(cx);
      return;
    }
    const zoom = settings().zoom ?? 1;
    const dx = (event.position.x - this.drag.from.x) / zoom;
    const dy = (event.position.y - this.drag.from.y) / zoom;
    if (!this.drag.moved && Math.hypot(dx, dy) < DRAG_START_PX) return;
    this.drag.moved = true;
    this.drag.at = { x: this.drag.start.x + dx, y: this.drag.start.y + dy };
    cx.notify();
  }

  // Drops it: saves where it went as a fraction of the map, so it keeps its
  // place when the map is resized.
  endDrag(cx) {
    const drag = this.drag;
    this.drag = null;
    if (!drag?.moved) return;
    this.dragEndedAt = Date.now();
    const { width, height } = this.size;
    const pins = shared(PINS_KEY) ?? {};
    const pin = { fx: drag.at.x / width, fy: drag.at.y / height };
    setShared(PINS_KEY, drag.kind === "hall"
      ? { ...pins, hall: pin }
      : { ...pins, stations: { ...pins.stations, [drag.id]: pin } });
    cx.notify();
  }

  addPuff(sprite, at, size, { fade, delay = 0, grow = null }) {
    if (stillness() || !visible()) return;
    this.puffCount += 1;
    this.puffs.set(this.puffCount, { sprite, x: at.x, y: at.y, size, grow, fade, delay, at: Date.now(), fading: false });
  }

  // A ship that moves more than a short hop flies nose-first: it shows the
  // heading sprite for its direction until the glide ends.
  trackTurns(drawn) {
    const now = Date.now();
    for (const [address, to] of drawn) {
      const from = this.drawn.get(address);
      if (from && Math.hypot(to.x - from.x, to.y - from.y) > TURN_MIN) {
        this.turning.set(address, { sprite: departSprite(this.classes.get(address) ?? "dart", headingOf(from, to)), at: now });
      }
    }
    this.drawn = drawn;
  }

  // A helper that finished flies home from its ship to its sector's station.
  trackHelpers(helpers, fleet, map, height) {
    const now = Date.now();
    const live = new Set(helpers.map((h) => h.address));
    for (const [address, h] of this.lastHelpers) {
      const from = this.drawn.get(h.parent);
      const parent = fleet.find((a) => a.address === h.parent);
      // A helper whose ship left too goes with it.
      if (live.has(address) || this.returning.has(address) || !from || !parent) continue;
      this.returning.set(address, { from, to: pad(map, parent, height), sprite: escortSprite(h), at: now, flying: false });
    }
    this.lastHelpers = new Map(helpers.map((h) => [h.address, h]));
  }

  render() {
    const t = theme();
    const c = colors(t);
    const fleet = fleetNow();
    const sectors = sectorsNow();
    const helpers = helpersNow(fleet);
    const beacons = beaconsNow();
    const cargo = cargoNow();
    const screens = screensNow();
    const drift = driftNow();
    const prs = prsNow();
    const reviews = reviewsNow();
    // A failure you've dismissed stays hidden; a new failing run shows again.
    const dismissed = new Set(shared(MAINCI_DISMISSED_KEY) ?? []);
    const redMain = Object.values(mainCiNow()).filter((ci) => ci.state === "red" && !dismissed.has(ci.url));
    const { width, height } = this.size;
    const collapsed = this.updateCollapse(fleet, sectors, beacons, prs);
    const map = chart(width, height, sectors, shared(PINS_KEY) ?? {}, reviews.length > 0, collapsed);
    // Ships of collapsed sectors orbit their small station; the rest take
    // berths. A sector that just opened launches its ships again.
    const open = fleet.filter((a) => !collapsed.has(a.space));
    const tucked = fleet.filter((a) => collapsed.has(a.space));
    if (this.lastCollapsed) {
      for (const a of open) if (this.lastCollapsed.has(a.space)) this.launching.set(a.address, Date.now());
    }
    this.lastCollapsed = collapsed;
    const orbitNow = stillness() ? 0 : Date.now();
    const orbits = orbitSpots(map, tucked, orbitNow);
    // Each station's antenna light: the status of its sector's most recently
    // changed chat, or idle when it has none.
    const latest = new Map();
    for (const a of fleet) {
      if (!latest.has(a.space) || a.seq > latest.get(a.space).seq) latest.set(a.space, a);
    }
    // While dragging, only the thing under the pointer moves; ships and
    // everything else find their places again on drop.
    const dragged = this.drag?.moved ? this.drag : null;
    const drawnAt = (kind, id, spot) => (dragged && dragged.kind === kind && dragged.id === id ? dragged.at : spot);
    const berthed = berths(open, map, width, height, shared(SELECTED));
    const plates = berthed.plates;
    const spots = new Map([...berthed.spots, ...orbits]);
    this.trackArrivalsAndDepartures(spots, width, height);
    // Kept after the agent is gone, so a departing ship keeps its hull.
    for (const a of fleet) this.classes.set(a.address, shipClass(a));
    for (const address of this.classes.keys()) {
      if (!spots.has(address) && !this.departing.has(address)) this.classes.delete(address);
    }
    for (const address of this.peeks.keys()) {
      if (!spots.has(address)) this.peeks.delete(address);
    }
    const drawn = new Map(fleet.map((a) => [a.address, this.launching.has(a.address) && !collapsed.has(a.space) ? pad(map, a, height) : spots.get(a.address)]));
    this.trackTurns(drawn);
    this.trackHelpers(helpers, fleet, map, height);
    // Ship names for the links' tooltips, worked out only when asked for.
    const names = new Map();
    const nameOf = (address) => {
      if (!names.has(address)) {
        const a = fleet.find((x) => x.address === address);
        names.set(address, a ? label(a) : address);
      }
      return names.get(address);
    };
    const where = demoOn() ? null : new Map(panes().filter((p) => p.terminal).map((p) => [p.pane, p]));
    const groups = formations(open.filter((a) => drawn.get(a.address)).map((a) => ({
      address: a.address,
      key: ticketKey(a.demo ? a.branch : where.get(a.pane)?.branch, a.tab_name) ?? ticketKey(nameOf(a.address)),
      spot: drawn.get(a.address),
      x: drawn.get(a.address).x,
    })));
    // Collision tags keep off stations and ships.
    const tagTaken = [
      ...[...map.stations.values()].map((st) => ({ x: st.x - 20, y: st.y - BEACON_H, w: STATION.w + 40, h: STATION.h + 24 + BEACON_H })),
      ...[...map.small.values()].map(smallBox),
      ...open.filter((a) => drawn.get(a.address)).map((a) => shipBox(drawn.get(a.address), false)),
    ];
    const linkParts = [
      ...formationLinks(t, groups, nameOf),
      ...collisionLinks(t, collisionsNow(), drawn, nameOf, tagTaken),
      commsLinks(t, commsNow(), drawn, nameOf, Date.now()),
    ];
    const links = linkParts.flatMap((part) => part.lines);
    const linkTags = linkParts.flatMap((part) => part.tags);
    const selected = shared(SELECTED);
    const alert = fleet.some((a) => a.status === "blocked");
    if (alert && !this.alertSince) {
      this.alertSince = Date.now();
      this.alertSettled = false;
    }
    if (!alert) this.alertSince = null;

    const delivered = fleet.filter((a) => a.status === "done");
    const deliveries = delivered.length;
    const oldest = delivered.reduce((first, a) => (!first || (a.since ?? 0) < (first.since ?? 0) ? a : first), null);
    const hallSpot = drawnAt("hall", "hall", map.hall);
    const hall = v_flex()
      .id("flotilla-hall")
      .absolute()
      .left(hallSpot.x)
      .top(hallSpot.y)
      .cursor_grab()
      .tooltip(oldest ? `L1LY · click to review ${label(oldest)}, the oldest of ${deliveries} · drag to move` : "L1LY · all clear · drag to move")
      .on_mouse_down("left", (e) => this.dragApi.start("hall", "hall", e, map.hall))
      // The review queue: each click goes to the delivery that has waited
      // longest. Looking at it docks it, so the next click finds the next one.
      .on_click(() => {
        if (oldest && !this.dragApi.wasDrag()) command("agent.focus", { terminal: oldest.address });
      })
      .w(HALL.w)
      .items_center()
      .child(image("mods/flotilla-map/hall.svg").w(HALL.w).h(HALL.h).flex_none())
      .child(div().px(SPACE.half).bg(c.plate).text_color(c.text).child("L1LY"))
      .child(deliveries > 0
        ? pulse(div().px(SPACE.half).bg(c.plate).text_color(c.status.done).child(`${deliveries} AWAITING REVIEW`), "ambient")
        : div().px(SPACE.half).bg(c.plate).text_color(c.faint).child("ALL CLEAR"));

    return div()
      .id("flotilla-scene")
      .relative()
      .size_full()
      .overflow_hidden()
      .font_family(PIXEL)
      .text_size(16)
      .bg(c.space)
      .on_mouse_down("right", (_e, cx) => openSectorMenu(cx))
      .on_mouse_move((e, cx) => this.moveDrag(e, cx))
      .on_mouse_up("left", (_e, cx) => this.endDrag(cx))
      .on_size_change((size, cx) => {
        // Sizes arrive in window px; positions are written in zoom-1 px.
        const zoom = settings().zoom ?? 1;
        this.size = { width: size.width / zoom, height: size.height / zoom };
        cx.notify();
      })
      // The still sky is one picture; a few stars on top twinkle.
      .child(image("mods/flotilla-map/starfield.svg").absolute().left(0).top(0).w(SKY.w).h(SKY.h).opacity(scenery() * 0.6))
      .children(starfield(width, height, c.faint, 30, TWINKLERS))
      .children(backdrop(width, height).map(([art, x, y, w, h]) =>
        image(`mods/flotilla-map/${art}.svg`).absolute().left(x).top(y).w(w).h(h).opacity(scenery())))
      .child(lattice(map))
      .when(trafficOn(), (el) => el.children(drifters(width, height)))
      .when(Boolean(this.comet) && trafficOn() && !stillness(), (el) => el.child(comet(this.comet)))
      .when(Boolean(this.drone) && trafficOn(), (el) => el.child(drone(this.drone)))
      .when(alert, (el) => el.child(alertFrame(t, this.alertSettled)))
      .children(links)
      .child(hall)
      .when(reviews.length > 0, (el) => el.child(couriers(t, reviews, courierDock(hallSpot))))
      .children(sectors.filter((s) => map.stations.has(s.id)).map((s) => station(s, drawnAt("station", s.id, map.stations.get(s.id)), t, beacons[s.id], cargo[s.id], drift[s.id], this.dragApi, latest.get(s.id)?.status ?? "idle")))
      .children(sectors.filter((s) => map.small.has(s.id)).map((s) => smallStation(s, drawnAt("station", s.id, map.small.get(s.id)), t, {
        crew: tucked.filter((a) => a.space === s.id),
        beacon: beacons[s.id],
        load: cargo[s.id],
        drift: drift[s.id],
        drag: this.dragApi,
        light: latest.get(s.id)?.status ?? "idle",
        selected,
        now: orbitNow,
      })))
      .children(open.map((a) => ship(a, drawn.get(a.address), t, {
        selected: a.address === selected,
        pr: prs[a.address] ?? null,
        peek: this.peeks.get(a.address)?.text ?? null,
        onHover: (ship, cx) => this.fetchPeek(ship, cx),
        plate: plates.get(a.address) ?? "name",
        turning: this.turning.get(a.address)?.sprite ?? null,
        helpers: helpers.filter((h) => h.parent === a.address),
        health: screens[a.address] ?? null,
      })))
      .children([...this.departing].map(([address, ghost]) => departingShip(address, ghost)))
      .children(linkTags)
      .children([...this.returning].map(([address, ghost]) => returningEscort(address, ghost)))
      .children([...this.puffs].map(([id, p]) => puff(id, p)))
      .when(redMain.length > 0, (el) => el.child(mainCiBanner(t, redMain, width)));
  }
}
