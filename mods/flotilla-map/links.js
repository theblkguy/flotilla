import { exec } from "herdr";

// Relationships between ships, drawn as quiet lines on the map:
//
// Formations: ships working on the same ticket. The ticket is the first 4 to
// 6 digit number in the ship's branch, else its tab name, else its label.
//
// Collisions: two agents with uncommitted changes to the same files, in two
// different folders of one repo (a main checkout and its worktrees). Agents
// sharing one folder can't be told apart by file, so they never collide.
// The scene polls git and shares the list under COLLISIONS_KEY.
//
// Comms: messages agents send each other with `hc send`. screens.js reads
// them off the screens and shares them under its COMMS_KEY as
// [{ from, to, text, at }], oldest first, at most 20, none older than 10
// minutes. `from` and `to` are agent addresses.
export const COLLISIONS_KEY = "flotilla.collisions";
export const COLLISIONS_POLL_MS = 30000;

// A message's dot takes this long to fly from sender to receiver, and its
// line stays this long after it lands.
export const COMMS_TRAVEL_MS = 6000;
export const COMMS_LINGER_MS = 20000;

// Ticket numbers don't start with 0, which also skips most random suffixes.
const TICKET = /(?:^|[^A-Za-z0-9])#?([1-9]\d{3,5})(?![A-Za-z0-9])/;

export function ticketKey(...texts) {
  for (const text of texts) {
    const found = text ? TICKET.exec(text) : null;
    if (found) return found[1];
  }
  return null;
}

// Ships that share a ticket, two or more to a formation, each chained left
// to right. `ships` is [{ address, key, x }].
export function formations(ships) {
  const byKey = new Map();
  for (const s of ships) {
    if (!s.key) continue;
    byKey.set(s.key, [...(byKey.get(s.key) ?? []), s]);
  }
  return [...byKey]
    .filter(([, crew]) => crew.length > 1)
    .map(([key, crew]) => ({ key, ships: [...crew].sort((a, b) => a.x - b.x) }));
}

// The paths in `git status --porcelain` output, relative to the repo root. A
// rename counts as its new path.
export function changedPaths(stdout) {
  return stdout.split("\n")
    .filter((line) => line.trim())
    .map((line) => line.slice(3).split(" -> ").pop().replace(/^"(.*)"$/, "$1"));
}

// A collision keeps this many of its shared paths, and how many there are.
const COLLISION_FILES_KEPT = 20;

// Every pair of ships whose folders are two different checkouts of one repo
// with changes to the same paths. `folders` is [{ top, repo, files, ships }],
// one per checkout. Each pair is listed once, its addresses sorted.
export function collisionsAmong(folders) {
  const found = [];
  folders.forEach((one, i) => {
    for (const other of folders.slice(i + 1)) {
      if (one.repo !== other.repo || one.top === other.top) continue;
      const theirs = new Set(other.files);
      const shared = one.files.filter((f) => theirs.has(f)).sort();
      if (!shared.length) continue;
      for (const a of one.ships) {
        for (const b of other.ships) found.push({ ships: [a, b].sort(), files: shared.slice(0, COLLISION_FILES_KEPT), count: shared.length });
      }
    }
  });
  return found.sort((x, y) => x.ships.join(" ").localeCompare(y.ships.join(" ")));
}

function git(folder, args) {
  return exec("git", args, { cwd: folder, timeout: 10000 }).catch(() => null);
}

// The checkout a folder is in and its git common dir, which a main checkout
// and its worktrees share. Null when it isn't a repo.
export async function fetchCheckout(folder) {
  const read = await git(folder, ["rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir"]);
  if (!read || read.code !== 0) return null;
  const [top, common] = read.stdout.trim().split("\n");
  return top && common ? { top, common } : null;
}

// The repo's origin url, else its common dir, so worktrees of a repo with no
// remote still count as one repo.
export async function fetchRepoKey(checkout) {
  const origin = await git(checkout.top, ["remote", "get-url", "origin"]);
  return origin && origin.code === 0 && origin.stdout.trim() ? origin.stdout.trim() : checkout.common;
}

export async function fetchChangedPaths(checkout) {
  const status = await git(checkout.top, ["status", "--porcelain"]);
  return status && status.code === 0 ? changedPaths(status.stdout) : null;
}

// Where on the line from `from` to `to` a message's dot is, `age` ms after it
// was sent, on whole pixels.
export function travelPoint(from, to, age) {
  const p = Math.min(1, Math.max(0, age / COMMS_TRAVEL_MS));
  return { x: Math.round(from.x + (to.x - from.x) * p), y: Math.round(from.y + (to.y - from.y) * p) };
}

// Evenly spaced points for a dotted line between two hull centers, leaving
// out the stretch under each hull, at most `limit` of them.
export function dotsBetween(from, to, { gap = 18, clear = 32, limit = 10 } = {}) {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const open = length - 2 * clear;
  if (open <= 0) return [];
  const count = Math.min(limit, Math.max(1, Math.floor(open / gap)));
  return Array.from({ length: count }, (_, i) => {
    const along = (clear + (open * (i + 0.5)) / count) / length;
    return { x: Math.round(from.x + (to.x - from.x) * along), y: Math.round(from.y + (to.y - from.y) * along) };
  });
}
