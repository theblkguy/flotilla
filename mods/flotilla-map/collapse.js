// Quiet sectors collapse on the map: a small station with its docked ships
// in a close orbit, lined up along the bottom of the station area, so the
// sectors in use get the room. A sector is quiet when it isn't the one
// you're in, every ship in it is docked, and nothing on it is moving or
// needs you. It collapses after QUIET_MS of that, and opens again the moment
// anything happens there.
//
// You can also collapse or expand one by hand, even the one you're in. A
// choice holds until the sector's state changes: a collapse you asked for
// lasts until something there needs you or you switch to it, and an expand
// lasts until the sector is next busy, then the usual rule takes over again.
//
// No imports, so it runs under plain Node for tests.

// Which sectors are collapsed right now, as a list of ids. The scene writes
// it; the sector menu and TAD-OHW read it.
export const COLLAPSED_KEY = "flotilla.collapsed";
// Choices made from the sector menu, by sector id: "collapse" or "expand".
// The menu writes them; the scene clears one once it no longer applies.
export const COLLAPSE_CHOICES_KEY = "flotilla.collapse-choices";
// How long a sector has to stay quiet before it collapses on its own.
export const QUIET_MS = 5 * 60 * 1000;

// Beacon states that need you. A PR waiting on reviewers doesn't, nor does
// a merged or closed one; checks running don't either, but they keep a
// sector open.
const BEACON_NEEDS_YOU = new Set(["failed", "conflicts", "changes", "ready"]);

function needsYou(crew, beacon, prs) {
  if (beacon && BEACON_NEEDS_YOU.has(beacon.kind)) return true;
  return crew.some((a) => a.status === "blocked" || a.status === "done"
    || (prs[a.address]?.trouble && !prs[a.address].merged));
}

function quiet(sector, crew, beacon, prs) {
  if (sector.active || needsYou(crew, beacon, prs)) return false;
  return crew.every((a) => a.status === "idle") && (!beacon || ["review", "merged", "closed"].includes(beacon.kind));
}

// Works out which sectors are collapsed. `quietSince` maps a sector id to
// when it went quiet; `choices` are the menu's; `activeBefore` is the id of
// the sector that was active last time (undefined on the first call), so a
// switch to a collapsed sector opens it. Returns the collapsed ids, the new
// quietSince, and the choices that still apply.
export function collapsing({ sectors, fleet, beacons = {}, prs = {}, choices = {}, quietSince = {}, activeBefore, now, wait = QUIET_MS }) {
  const collapsed = [];
  const since = {};
  const kept = {};
  for (const s of sectors) {
    const crew = fleet.filter((a) => a.space === s.id);
    const calm = quiet(s, crew, beacons[s.id], prs);
    if (calm) since[s.id] = quietSince[s.id] ?? now;
    let choice = choices[s.id];
    if (choice === "expand" && !calm) choice = undefined;
    const switchedTo = s.active && activeBefore !== undefined && activeBefore !== s.id;
    if (choice === "collapse" && (switchedTo || needsYou(crew, beacons[s.id], prs))) choice = undefined;
    if (choice) kept[s.id] = choice;
    const shut = choice === "collapse" || (choice !== "expand" && calm && now - since[s.id] >= wait);
    if (shut) collapsed.push(s.id);
  }
  return { collapsed, quietSince: since, choices: kept };
}
