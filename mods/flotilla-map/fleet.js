import { div } from "gpui-kit";
import { agents, spaces, terminals, shared, focused, layoutOptions, run, exec, window as appWindow } from "herdr";
import { MOTION, scenery, loop } from "./tokens.js";
import { demoFleet, demoSpaces, demoHelpers, demoBeacons, demoCargo, demoDrift, demoReviews, demoPrs, demoInbox, demoMainCi, demoComms, demoCollisions, demoScreens } from "./demo.js";
import { COLLISIONS_KEY } from "./links.js";
import { BEACONS_KEY } from "./beacons.js";
import { CARGO_KEY } from "./cargo.js";
import { DRIFT_KEY } from "./drift.js";
import { REVIEWS_KEY } from "./reviews.js";
import { PRS_KEY, prReports } from "./prs.js";
import { INBOX_KEY } from "./inbox.js";
import { MAINCI_KEY } from "./mainci.js";
import { SUBAGENTS_KEY } from "./subagents.js";
import { COMMS_KEY, SCREENS_KEY } from "./screens.js";

// Where every role gets its data: the real fleet, or the made-up one when the
// layout's "Demo fleet" option is on.
export function demoOn() {
  return layoutOptions().demo === true;
}

export function fleetNow() {
  return demoOn() ? demoFleet(Date.now()) : agents();
}

export function sectorsNow() {
  return demoOn() ? demoSpaces(Date.now()) : spaces();
}

// Sectors are numbered in Roman numerals: the sector list, its folded rail
// and the sector menu.
const NUMERALS = [["X", 10], ["IX", 9], ["V", 5], ["IV", 4], ["I", 1]];

export function roman(n) {
  let out = "";
  for (const [glyph, value] of NUMERALS) {
    while (n >= value) {
      out += glyph;
      n -= value;
    }
  }
  return out;
}

// Helpers are terminals an agent started (`hc run`), still running.
// Helpers an agent runs inside its own session join them, read from its
// screen. The text after a helper's name is what it's doing right now and
// keeps changing, so its address is its name and place in the list.
export function helpersNow(fleet) {
  if (demoOn()) return demoHelpers(Date.now());
  const ships = new Set(fleet.map((a) => a.address));
  const inSession = Object.entries(shared(SUBAGENTS_KEY) ?? {})
    .filter(([parent]) => ships.has(parent))
    .flatMap(([parent, list]) => list.map((h, i) => ({
      address: `${parent}:${h.name}:${i}`, parent, name: `${h.name}: ${h.task}`, status: "working", kind: "agent",
    })));
  return [...terminals().filter((x) => x.state === "live" && ships.has(x.parent)), ...inSession];
}

// Each sector's pull request beacon, by sector id.
export function beaconsNow() {
  return demoOn() ? demoBeacons(Date.now()) : (shared(BEACONS_KEY) ?? {});
}

// Each sector's uncommitted changes, by sector id.
export function cargoNow() {
  return demoOn() ? demoCargo(Date.now()) : (shared(CARGO_KEY) ?? {});
}

// Recent messages between agents, oldest first (see links.js).
export function commsNow() {
  return demoOn() ? demoComms(Date.now()) : (shared(COMMS_KEY) ?? []);
}

// Pairs of ships changing the same files in two checkouts of one repo.
export function collisionsNow() {
  return demoOn() ? demoCollisions(Date.now()) : (shared(COLLISIONS_KEY) ?? []);
}

// Each ship's health read from its screen, by address: { context, stalledFor, shell }.
export function screensNow() {
  return demoOn() ? demoScreens(Date.now()) : (shared(SCREENS_KEY) ?? {});
}

// Unread GitHub notifications other than review requests, newest first.
export function inboxNow() {
  return demoOn() ? demoInbox(Date.now()) : (shared(INBOX_KEY) ?? []);
}

// Whether CI passes on each repo's default branch, by remote url.
export function mainCiNow() {
  return demoOn() ? demoMainCi(Date.now()) : (shared(MAINCI_KEY) ?? {});
}

// Open pull requests waiting on your review, oldest first.
export function reviewsNow() {
  return demoOn() ? demoReviews(Date.now()) : (shared(REVIEWS_KEY) ?? []);
}

// How far each sector's branch has drifted from the default branch, by sector id.
export function driftNow() {
  return demoOn() ? demoDrift(Date.now()) : (shared(DRIFT_KEY) ?? {});
}

// Each ship's pull request, by ship address.
export function prsNow() {
  return demoOn() ? demoPrs(Date.now()) : (shared(PRS_KEY) ?? {});
}

export function openUrl(url) {
  if (!demoOn()) exec("open", [url]).catch(() => null);
}

// App commands that act on a ship or sector. Demo ships aren't real, so
// there's nothing to go to.
export function command(name, args) {
  if (!demoOn()) run(name, args);
}

// Whether the window is on screen, so timers can skip decoration while it
// isn't. Null during `herdr-app check`, where there is no window, counts as
// visible.
export function visible() {
  return appWindow()?.visible !== false;
}

// The local calendar day a moment falls on, like "2026-12-09".
export function dayKey(time) {
  const d = new Date(time);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// The day's numbers for the mission debrief. TAD-OHW's log keeps them and
// shares them under this key (the demo fleet under its own), so they survive
// restarts and the debrief can read them.
export function debriefKey() {
  return demoOn() ? "flotilla.debrief-demo" : "flotilla.debrief";
}

export function emptyDay(day) {
  return { day, deliveries: 0, alerts: 0, ciFailures: 0, commits: 0, launches: 0, flightMs: 0, longest: null, sectors: {} };
}

// Where you've dragged stations and L1LY on the map: { stations: { [space id]:
// { fx, fy } }, hall: { fx, fy } }, as fractions of the map's size so they
// keep their place when it's resized. Shared state, so it survives restarts
// and the map's menu can reset it.
export const PINS_KEY = "flotilla.map-pins";

// A request for a new sector in a folder you choose: { at }. The sector
// menu is a popup, and a popup closes as soon as the system's folder picker
// takes focus, so the HUD, which is always on screen, opens the picker.
export const NEW_SECTOR_KEY = "flotilla.new-sector";

export const SELECTED = "flotilla.selected";
// A request for TAD-OHW to report on a ship: { address, at }. Set by clicking
// TAD-OHW or a ship on the map; TAD-OHW's panel answers it.
export const REPORT = "flotilla.report";

export const WORDS = { working: "IN FLIGHT", blocked: "RED ALERT", done: "DELIVERED", idle: "DOCKED" };
export const SHIP_POSE = { working: "flight", blocked: "alert", done: "delivered", idle: "docked" };

// A ship's class comes from the agent it carries: Claude Code flies a Dart,
// Codex a Lance, and any other agent a Skiff.
export const CLASS_NAMES = { dart: "DART", lance: "LANCE", skiff: "SKIFF" };

export function shipClass(a) {
  const app = `${a.app ?? ""} ${a.program?.key ?? ""}`;
  if (app.includes("claude")) return "dart";
  if (app.includes("codex")) return "lance";
  return "skiff";
}

// The Dart's sprites came first and keep their plain names.
function hullName(cls) {
  return cls === "dart" ? "ship" : `ship-${cls}`;
}

export function shipSprite(status, cls) {
  return `mods/flotilla-map/${hullName(cls)}-${SHIP_POSE[status]}.svg`;
}

export function departSprite(cls, heading) {
  return `mods/flotilla-map/${hullName(cls)}-depart-${heading}.svg`;
}

// A callsign that stays with a ship for its terminal's life: its class and a
// number worked out from its address.
export function callsign(a) {
  let n = 7;
  for (const ch of a.address) n = (n * 31 + ch.charCodeAt(0)) % 9973;
  return `${CLASS_NAMES[shipClass(a)]}-${String(n % 100).padStart(2, "0")}`;
}

// A ship is called what you called it: its pane's name, else its tab's name
// once you've named the tab, else the title its program set.
export function label(a) {
  const tab = sectorsNow().flatMap((s) => s.tabs).find((x) => x.id === a.tab);
  const title = (a.title ?? "").replace(/^[^\p{L}\p{N}]+/u, "").trim();
  return a.pane_name || (tab?.named ? tab.name : "") || title || `tab ${a.tab_name}`;
}

// The ship TAD-OHW reports on: the one selected on the map, else the agent on
// screen, else the first in the fleet.
export function selectedShip(fleet) {
  const chosen = shared(SELECTED);
  return fleet.find((a) => a.address === chosen)
    ?? fleet.find((a) => a.address === focused()?.agent)
    ?? fleet[0];
}

export function missionName(tab, fleet) {
  if (tab.named) return tab.name;
  const crew = fleet.find((a) => a.tab === tab.id);
  return crew ? label(crew) : `Mission ${tab.index}`;
}

export function elapsed(since, now) {
  if (!since) return "";
  const minutes = Math.floor((now - since) / 60000);
  if (minutes < 60) return `T+${minutes}m`;
  return `T+${Math.floor(minutes / 60)}h${minutes % 60}m`;
}

export function clock(at) {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

const STARS = ["∙", "·", "+", "∙", "*", "·"];
// Mostly the theme's dim star color, with a few blue-white and warm stars.
// Stars are scenery: they twinkle slowly and never brighter than the layer.
const STAR_TINTS = [null, null, "#a6c8ff", null, "#ffe6a8", null, "#ffffff"];

// A fixed spot from 0 to 1 for star `i`: the same on every render, and
// mixed well enough that stars don't fall into lines.
function starSpot(i, salt) {
  let n = Math.imul(i + 1, 0x9e3779b1) ^ salt;
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// Twinkling stars as elements. The map draws only a few over its still
// starfield picture (`limit`); small panels draw them all.
export function starfield(width, height, color, density = 38, limit = Infinity) {
  const count = Math.min(limit, Math.max(12, Math.floor((width * height) / (density * 60))));
  const stars = [];
  for (let i = 0; i < count; i++) {
    const x = starSpot(i, 0x51ed);
    const y = starSpot(i, 0x2f7a);
    const star = div()
      .absolute()
      .left(Math.floor(x * width))
      .top(Math.floor(y * (height - 14)))
      .opacity(scenery())
      .text_color(STAR_TINTS[i % STAR_TINTS.length] ?? color)
      .child(STARS[i % STARS.length]);
    stars.push(loop(star, "opacity", { from: 0.1, to: scenery(), period: MOTION.ambient + (i % 7) * 400 }));
  }
  return stars;
}

// A made-up star catalog name for a departing probe's mission.
function designation() {
  const letter = "KGMFAB"[Math.floor(Math.random() * 6)];
  return `${letter}-${1000 + Math.floor(Math.random() * 9000)}`;
}

// TAD-OHW only speaks up for a task that ran at least as long as Settings >
// Look > "TAD-OHW speaks after" (default 5 minutes; "0" means every task). A
// shorter one still gets Herdr's own toast when it finishes or needs you.
function speakAfterMs() {
  const minutes = Number(layoutOptions().tad_speak_after ?? 5);
  return (Number.isFinite(minutes) ? minutes : 5) * 60000;
}

// How long an agent worked before this change, in minutes, when that's long
// enough to say out loud; null otherwise. With no threshold every task
// counts, even one Herdr has no start time for.
function spokenMinutes(before, a) {
  const threshold = speakAfterMs();
  const took = before?.status === "working" && before.since && a.since ? a.since - before.since : null;
  if (threshold === 0) return took === null ? 0 : Math.round(took / 60000);
  return took !== null && took >= threshold ? Math.round(took / 60000) : null;
}

// The spoken line for a change, with how long it took when that's a minute or
// more. Null when it isn't worth saying.
function spokenLine(text, minutes) {
  if (minutes === null) return null;
  return minutes >= 1 ? `${text}, after ${minutes} ${minutes === 1 ? "minute" : "minutes"}.` : `${text}.`;
}

// What TAD-OHW says when an agent moves between statuses. Null for changes
// that aren't news, like a delivered result being looked at.
function report(before, a) {
  const name = label(a);
  if (before?.status === a.status) return null;
  const minutes = spokenMinutes(before, a);
  // A quick agent can report its first status only when its turn ends, so a
  // new ship may first appear already done or blocked: that is the news.
  if (!before && a.status !== "done" && a.status !== "blocked") return { kind: "launch", text: `[New probe launched: ${name}.]` };
  switch (a.status) {
    case "done": return { kind: "done", text: `[Payload delivered: ${name}. Awaiting review.]`, say: spokenLine(`Payload delivered. ${name}`, minutes) };
    case "blocked": return { kind: "blocked", text: `[Alert: ${name} requires your input.]`, say: spokenLine(`Alert. ${name} requires input`, minutes) };
    case "working":
      return before.status === "blocked"
        ? { kind: "working", text: `[${name} cleared. Resuming flight.]` }
        : { kind: "working", text: `[${name} engaged. New task underway.]` };
    case "idle":
      return before.status === "working" ? { kind: "idle", text: `[${name} standing down.]` } : null;
  }
}

// What TAD-OHW says when someone else comments on or reviews a sector's pull
// request: who, and how many. Null when nothing is new. A change request has
// its own line from the beacon, so it isn't counted again here.
function feedbackReport(before, now) {
  if (!before || !now || before.number !== now.number) return null;
  const seen = before.feedback?.recent[0]?.at ?? "";
  const fresh = (now.feedback?.recent ?? []).filter((f) => f.at > seen && f.kind !== "changes");
  if (!fresh.length) return null;
  const who = [...new Set(fresh.map((f) => f.who))].join(", ");
  const n = fresh.length;
  return { kind: "working", text: `[${now.sector}: ${n} new ${n === 1 ? "comment" : "comments"} on PR #${now.number} from ${who}.]`, say: `New comments. ${now.sector}.` };
}

// What TAD-OHW says when a sector's pull request beacon changes: its new
// state, and when it's queued to merge. A merge chimes and is said out loud;
// a close without a merge is only logged. A beacon that goes away (the
// sector moved to another branch) isn't news.
function beaconReports(before, now) {
  if (!now) return [];
  const same = before?.number === now.number;
  const pr = `PR #${now.number}`;
  const out = [];
  if (now.kind === "merged" || now.kind === "closed") {
    // Only a PR seen open first: a branch merged long ago isn't news.
    if (!same || before.kind === "merged" || before.kind === "closed") return out;
    out.push(now.kind === "merged"
      ? { kind: "done", text: `[${now.sector}: ${pr} merged.]`, say: `Merged. ${now.sector}.` }
      : { kind: "idle", text: `[${now.sector}: ${pr} closed without merging.]` });
    return out;
  }
  if (!same || before.kind !== now.kind) {
    // A different PR (the sector moved to another branch) reads as new.
    const said = beaconState(same ? before : null, now, pr);
    if (said) out.push(said);
  }
  if (now.queued && !(same && before.queued)) {
    const where = now.queued.position ? ` (merge queue, position ${now.queued.position})` : now.queued.by === "auto-merge" ? " (auto-merge)" : "";
    out.push({ kind: "working", text: `[${now.sector}: ${pr} queued to merge${where}.]` });
  }
  return out;
}

function beaconState(before, now, pr) {
  switch (now.kind) {
    case "failed": {
      const names = now.failures.slice(0, 2).map((f) => f.name).join(", ");
      return { kind: "blocked", text: `[${now.sector}: CI failed on ${pr}${names ? `: ${names}` : ""}.]`, say: `CI failure. ${now.sector}.`, sector: now.sectorId };
    }
    case "conflicts": return { kind: "blocked", text: `[${now.sector}: ${pr} has merge conflicts.]`, say: `Merge conflicts. ${now.sector}.` };
    case "changes": {
      const who = now.feedback?.recent.find((f) => f.kind === "changes")?.who;
      return { kind: "blocked", text: `[${now.sector}: changes requested on ${pr}${who ? ` by ${who}` : ""}.]`, say: `Changes requested. ${now.sector}.` };
    }
    case "ready": return { kind: "done", text: `[${now.sector}: ${pr} is ready to merge.]`, say: `Pull request ready. ${now.sector}.` };
    case "running": return before ? null : { kind: "launch", text: `[${now.sector}: ${pr} opened. Checks running.]` };
    case "review":
      return before ? { kind: "working", text: `[${now.sector}: checks passed on ${pr}. Awaiting review.]` }
        : { kind: "launch", text: `[${now.sector}: ${pr} opened.]` };
  }
  return null;
}

// What TAD-OHW says when a sector's cargo changes: only a commit is news.
// HEAD moving while files dropped means a commit, not a branch switch.
function cargoReport(before, now) {
  if (!before || !now || !before.head || before.head === now.head || now.files >= before.files) return null;
  return { kind: "cargo", text: `[${now.sector}: cargo secured. Commit ${now.head}.]` };
}

// A pull request's short name for the log, like "web-app#4207".
function reviewName(pr) {
  return `${pr.repo.split("/").pop()}#${pr.number}`;
}

// What a notification's subject is called in the log, like "web-app#4207",
// or the repo alone when it has no number.
function inboxName(n) {
  const short = n.repo.split("/").pop();
  return inboxNumber(n) ? `${short}#${inboxNumber(n)}` : short;
}

function inboxNumber(n) {
  return n.url.match(/\/(?:pull|issues)\/(\d+)$/)?.[1] ?? null;
}

function shortTitle(title) {
  return title.length > INBOX_TITLE_CHARS ? `${title.slice(0, INBOX_TITLE_CHARS - 1).trimEnd()}…` : title;
}

// How TAD-OHW logs and says each kind of notification he announces. Comments
// on pull requests are left to their beacons.
const INBOX_NEWS = {
  mention: { text: (name, title) => `[Mention: ${name} · "${title}"]`, say: "You were mentioned." },
  team_mention: { text: (name, title) => `[Team mention: ${name} · "${title}"]`, say: "Your team was mentioned." },
  assign: { text: (name, title) => `[Assigned: ${name} · "${title}"]`, say: "You were assigned." },
  comment: { text: (name, title) => `[New comment on ${name} · "${title}"]`, say: null, type: "Issue" },
};
const INBOX_TITLE_CHARS = 40;
// A collision's log line lists this many of its files.
const COLLISION_FILES_SHOWN = 3;

function helperName(h) {
  return h.name || h.address;
}

// How much the log keeps beyond what it shows: enough for a briefing after a
// long meeting, and a few status changes per ship for its flight log.
const HISTORY_SIZE = 200;
const FLIGHT_SEGMENTS = 8;
// TAD-OHW mentions a ship's context once it drops under this percent.
const LOW_CONTEXT = 10;

export class Log {
  constructor(fleet, helpers, beacons, cargo, size, day) {
    this.size = size;
    this.day = day;
    this.beacons = beacons;
    this.cargo = cargo;
    // The review requests seen last, by repo and number. Null until the
    // first list arrives.
    this.reviews = null;
    // The newest update seen on each notification, by id, and the last
    // settled CI state of each repo's default branch. Null until the first
    // list or map arrives.
    this.inbox = null;
    this.mainCi = null;
    // Each ship's health from the last call, by address, and the sectors
    // collapsed on the map. Null until the first arrives.
    this.screens = null;
    this.collapsed = null;
    this.history = [];
    this.flights = new Map(fleet.map((a) => [a.address, [{ status: a.status, from: a.since ?? Date.now() }]]));
    this.known = new Map(fleet.map((a) => [a.address, { status: a.status, name: label(a), since: a.since }]));
    this.helpers = new Map(helpers.map((h) => [h.address, { name: helperName(h), parent: h.parent }]));
    this.entries = [{
      kind: "boot",
      text: fleet.length
        ? `[TAD-OHW online. Monitoring ${fleet.length} ${fleet.length === 1 ? "probe" : "probes"}.]`
        : "[TAD-OHW online. No probes crewed.]",
      at: Date.now(),
    }];
  }

  // Adds what changed since the last call to the log, newest first, and
  // returns the new events.
  track(fleet, helpers, beacons, cargo, prs) {
    const now = Date.now();
    const events = [...this.trackPrs(prs, fleet, beacons, now)];
    for (const id of Object.keys(cargo)) {
      const said = cargoReport(this.cargo[id], cargo[id]);
      if (said) events.push({ ...said, at: now });
    }
    this.cargo = cargo;
    for (const id of new Set([...Object.keys(this.beacons), ...Object.keys(beacons)])) {
      events.push(...beaconReports(this.beacons[id], beacons[id]).map((said) => ({ ...said, at: now })));
      const feedback = feedbackReport(this.beacons[id], beacons[id]);
      if (feedback) events.push({ ...feedback, at: now });
    }
    this.beacons = beacons;
    const names = new Map(fleet.map((a) => [a.address, label(a)]));
    for (const h of helpers) {
      if (!this.helpers.has(h.address)) {
        events.push({ kind: "launch", text: `[${names.get(h.parent) ?? "A probe"} deployed a helper: ${helperName(h)}.]`, address: h.parent, at: now });
      }
    }
    const liveHelpers = new Set(helpers.map((h) => h.address));
    for (const [address, h] of this.helpers) {
      if (!liveHelpers.has(address)) events.push({ kind: "idle", text: `[Helper ${h.name} returned to base.]`, at: now });
    }
    this.helpers = new Map(helpers.map((h) => [h.address, { name: helperName(h), parent: h.parent }]));
    for (const a of fleet) {
      const said = report(this.known.get(a.address), a);
      if (said) events.push({ ...said, address: a.address, at: now });
    }
    const live = new Set(fleet.map((a) => a.address));
    for (const [address, before] of this.known) {
      if (!live.has(address)) events.push({ kind: "gone", text: `[${before.name} departing to survey system ${designation()}.]`, at: now });
    }
    this.known = new Map(fleet.map((a) => [a.address, { status: a.status, name: label(a), since: a.since }]));
    this.trackFlights(fleet, now);
    this.tally(events, fleet, now);
    if (events.length) {
      const newest = events.reverse();
      this.entries = [...newest, ...this.entries].slice(0, this.size);
      this.history = [...newest, ...this.history].slice(0, HISTORY_SIZE);
    }
    return events;
  }

  // Adds an entry for each pull request newly waiting on your review, and one
  // for each that newly has commits since your review, and returns them. The
  // first list is where the log starts, so what was already true isn't
  // announced. Null means no list has arrived yet.
  trackReviews(list) {
    if (list === null) return [];
    const before = this.reviews;
    // Requests with commits since your review, set alongside this.reviews.
    const updatedBefore = this.updatedReviews;
    this.reviews = new Set(list.map(reviewName));
    this.updatedReviews = new Set(list.filter((pr) => pr.updated).map(reviewName));
    if (!before) return [];
    const now = Date.now();
    const requested = list.filter((pr) => !before.has(reviewName(pr))).map((pr) => ({
      kind: "launch",
      text: `[Review requested: ${reviewName(pr)} from ${pr.author}.]`,
      say: `Review requested. ${pr.repo.split("/").pop().replace(/[-_]/g, " ")}, ${pr.number}.`,
      at: now,
    }));
    const updated = list.filter((pr) => pr.updated && !updatedBefore.has(reviewName(pr))).map((pr) => ({
      kind: "launch",
      text: `[${reviewName(pr)} has new commits since your review.]`,
      at: now,
    }));
    const events = [...requested, ...updated];
    if (events.length) {
      const newest = [...events].reverse();
      this.entries = [...newest, ...this.entries].slice(0, this.size);
      this.history = [...newest, ...this.history].slice(0, HISTORY_SIZE);
    }
    return events;
  }

  // News about each ship's pull request. Ships are grouped by PR, so two
  // ships on one PR announce once, and a PR a sector beacon already follows
  // is left to the beacon. The first PRs seen are a baseline.
  trackPrs(prs, fleet, beacons, now) {
    const followed = new Set(Object.values(beacons).map((b) => b.url));
    const byUrl = new Map();
    for (const a of fleet) {
      const pr = prs[a.address];
      if (pr && !followed.has(pr.url) && !byUrl.has(pr.url)) byUrl.set(pr.url, { pr, name: label(a), address: a.address });
    }
    const events = [];
    if (this.prs) {
      for (const [url, { pr, name, address }] of byUrl) {
        const before = this.prs.get(url);
        if (before) events.push(...prReports(before, pr, name).map((e) => ({ ...e, address, at: now })));
      }
    }
    this.prs = new Map([...byUrl].map(([url, { pr }]) => [url, pr]));
    return events;
  }

  // Adds an entry for each new mention, assignment or issue comment in your
  // GitHub inbox and returns them. A notification updated since it was last
  // seen counts as new again. The first list is where the log starts, like
  // review requests. Null means no list has arrived yet.
  trackInbox(list) {
    if (list === null) return [];
    const before = this.inbox;
    const unseen = (seen, n) => !seen.has(n.id) || n.updatedAt > seen.get(n.id);
    this.inbox = new Map(before ?? []);
    for (const n of list) {
      if (unseen(this.inbox, n)) this.inbox.set(n.id, n.updatedAt);
    }
    if (!before) return [];
    const now = Date.now();
    const events = list
      .filter((n) => unseen(before, n))
      .filter((n) => INBOX_NEWS[n.reason] && (!INBOX_NEWS[n.reason].type || INBOX_NEWS[n.reason].type === n.type))
      .map((n) => {
        const news = INBOX_NEWS[n.reason];
        const number = inboxNumber(n);
        return {
          kind: "launch",
          text: news.text(inboxName(n), shortTitle(n.title)),
          say: news.say && `${news.say} ${n.repo.split("/").pop().replace(/[-_]/g, " ")}${number ? `, ${number}` : ""}.`,
          url: n.url,
          at: now,
        };
      });
    this.remember(events);
    return events;
  }

  // Adds an entry when a repo's default branch turns red or goes back to
  // green, and returns them. Running doesn't settle anything, so red, running,
  // red again is one failure. A repo first seen is where its log starts, as is
  // the first map. Null means no map has arrived yet.
  trackMainCi(map) {
    if (map === null) return [];
    const before = this.mainCi;
    this.mainCi = new Map(before ?? []);
    const now = Date.now();
    const events = [];
    for (const [key, ci] of Object.entries(map)) {
      if (ci.state === "running") continue;
      const was = this.mainCi.get(key);
      this.mainCi.set(key, ci.state);
      if (!before || !was || was === ci.state) continue;
      events.push(ci.state === "red"
        ? {
          kind: "blocked",
          text: `[${ci.branch} is red in ${ci.repo}: ${ci.failed.join(", ")} failed.]`,
          say: `Main branch broken. ${ci.repo.replace(/[-_]/g, " ")}.`,
          url: ci.url,
          at: now,
        }
        : { kind: "done", text: `[${ci.branch} is green again in ${ci.repo}.]`, at: now });
    }
    this.remember(events);
    return events;
  }

  // Adds an entry when two ships start changing the same files, and one when
  // they stop, and returns them. Names are kept from when a collision was
  // first seen, so its end still reads right after a ship has gone. The
  // first list is where the log starts. Null means no list has arrived yet.
  trackCollisions(list) {
    if (list === null) return [];
    const before = this.collisions;
    const name = (address) => this.known.get(address)?.name ?? address;
    const key = (x) => x.ships.join(" ");
    this.collisions = new Map(list.map((x) => [key(x), before?.get(key(x)) ?? x.ships.map(name)]));
    if (!before) return [];
    const now = Date.now();
    const events = [];
    for (const x of list) {
      if (before.has(key(x))) continue;
      const [a, b] = this.collisions.get(key(x));
      const shown = x.files.slice(0, COLLISION_FILES_SHOWN).join(", ");
      const more = x.count > COLLISION_FILES_SHOWN ? ` and ${x.count - COLLISION_FILES_SHOWN} more` : "";
      events.push({
        kind: "blocked",
        text: `[Collision course: ${a} and ${b} both changed ${x.count} ${x.count === 1 ? "file" : "files"}: ${shown}${more}.]`,
        say: `Collision course. ${a} and ${b}.`,
        address: x.ships[0],
        // Red and spoken like an alert, but no agent is waiting on you, so
        // it isn't counted or answered as one.
        collision: true,
        at: now,
      });
    }
    for (const [k, [a, b]] of before) {
      if (!this.collisions.has(k)) events.push({ kind: "working", text: `[${a} and ${b} are clear of each other.]`, at: now });
    }
    this.remember(events);
    return events;
  }

  // Adds an entry for each new message between agents and returns them. A
  // message is known by its sender, receiver and when it was first seen. The
  // first list is where the log starts. Null means no list has arrived yet.
  trackComms(list) {
    if (list === null) return [];
    const before = this.comms;
    const key = (m) => `${m.from} ${m.to} ${m.at}`;
    this.comms = new Set(list.map(key));
    if (!before) return [];
    const now = Date.now();
    const name = (address) => this.known.get(address)?.name ?? address;
    const events = list.filter((m) => !before.has(key(m))).map((m) => ({
      kind: "launch",
      text: `[${name(m.from)} → ${name(m.to)}: "${shortTitle(m.text)}"]`,
      address: m.from,
      at: now,
    }));
    this.remember(events);
    return events;
  }

  // Adds an entry when a ship drops under 10% context, and when a working
  // ship's screen stops changing, and returns them. A ship's first health is
  // where its log starts. Null means no health has arrived yet.
  trackScreens(screens, fleet) {
    if (screens === null) return [];
    const before = this.screens ?? {};
    const now = Date.now();
    const events = [];
    for (const a of fleet) {
      const was = before[a.address];
      const health = screens[a.address];
      if (!was || !health) continue;
      if (health.context !== null && health.context < LOW_CONTEXT && (was.context === null || was.context >= LOW_CONTEXT)) {
        events.push({ kind: "working", text: `[${label(a)} is low on context: ${health.context}% left.]`, address: a.address, at: now });
      }
      if (a.status === "working" && health.stalledFor !== null && was.stalledFor === null) {
        events.push({ kind: "working", text: `[${label(a)}: no visible progress for ${Math.round(health.stalledFor / 60000)}m. It may be stuck.]`, address: a.address, at: now });
      }
    }
    this.screens = screens;
    this.remember(events);
    return events;
  }

  // Puts new events at the top of the log and its history.
  // Adds a line when a collapsed sector opens again because something
  // happened there, and returns it. Opening it yourself (switching to it,
  // or Expand sector) isn't news. The first list is where the log starts;
  // null means none has arrived yet.
  trackCollapsed(collapsed, sectors, choices) {
    if (collapsed === null) return [];
    const before = this.collapsed;
    this.collapsed = new Set(collapsed);
    if (!before) return [];
    const now = Date.now();
    const events = [];
    for (const id of before) {
      const s = sectors.find((x) => x.id === id);
      if (this.collapsed.has(id) || !s || s.active || choices[id] === "expand") continue;
      events.push({ kind: "wake", text: `[${s.name} is back in action.]`, at: now });
    }
    this.remember(events);
    return events;
  }

  remember(events) {
    if (!events.length) return;
    const newest = [...events].reverse();
    this.entries = [...newest, ...this.entries].slice(0, this.size);
    this.history = [...newest, ...this.history].slice(0, HISTORY_SIZE);
  }

  // Each ship's last few statuses and when each began, for its flight log.
  // A finished stretch of work also counts toward the day's time in flight.
  trackFlights(fleet, now) {
    for (const a of fleet) {
      const segments = this.flights.get(a.address);
      if (!segments) {
        this.flights.set(a.address, [{ status: a.status, from: a.since ?? now }]);
      } else if (segments[segments.length - 1].status !== a.status) {
        const last = segments[segments.length - 1];
        const from = a.since ?? now;
        if (last.status === "working") this.addFlight(label(a), from - last.from, now);
        this.flights.set(a.address, [...segments, { status: a.status, from }].slice(-FLIGHT_SEGMENTS));
      }
    }
    const live = new Set(fleet.map((a) => a.address));
    for (const address of this.flights.keys()) {
      if (!live.has(address)) this.flights.delete(address);
    }
  }

  // Starts a new day's numbers at midnight.
  today(now) {
    if (this.day.day !== dayKey(now)) {
      this.day = emptyDay(dayKey(now));
      this.dayChanged = true;
    }
    return this.day;
  }

  addFlight(name, ms, now) {
    if (ms <= 0) return;
    const day = this.today(now);
    day.flightMs += ms;
    if (!day.longest || ms > day.longest.ms) day.longest = { name, ms };
    this.dayChanged = true;
  }

  // Counts the day's news for the debrief. Deliveries and alerts are an
  // agent's; CI failures are a sector's beacon.
  tally(events, fleet, now) {
    const day = this.today(now);
    const sectorOf = new Map(fleet.map((a) => [a.address, a.space_name]));
    for (const e of events) {
      if (e.kind === "done" && e.address) {
        day.deliveries += 1;
        const sector = sectorOf.get(e.address) ?? "unknown";
        day.sectors[sector] = (day.sectors[sector] ?? 0) + 1;
      } else if (e.kind === "blocked" && e.address && !e.collision) day.alerts += 1;
      else if (e.kind === "blocked" && e.sector) day.ciFailures += 1;
      else if (e.kind === "cargo") day.commits += 1;
      else if (e.kind === "launch" && e.address && e.text.startsWith("[New probe")) day.launches += 1;
      else continue;
      this.dayChanged = true;
    }
  }

  // A ship's flight log, newest first: each status, when it began and how
  // long it lasted (the current one is still running).
  flight(address, now) {
    const segments = this.flights.get(address) ?? [];
    return segments
      .map((seg, i) => ({ ...seg, until: segments[i + 1]?.from ?? null }))
      .map((seg) => ({ ...seg, minutes: Math.max(0, Math.round(((seg.until ?? now) - seg.from) / 60000)) }))
      .reverse();
  }

  // Adds something TAD-OHW did for you, like answering an agent, to the log.
  note(kind, text, address) {
    const entry = { kind, text, address, at: Date.now() };
    this.entries = [entry, ...this.entries].slice(0, this.size);
    this.history = [entry, ...this.history].slice(0, HISTORY_SIZE);
  }

  // Everything that happened since a moment, newest first.
  since(at) {
    return this.history.filter((e) => e.at >= at);
  }
}
