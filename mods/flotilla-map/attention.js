// What needs you, most urgent first: ships on red alert, then deliveries
// awaiting review (each oldest first), then pull requests in trouble (a
// ship's own, then sector beacons), then review requests you owe, oldest
// first. Each item's `go` is what clicking it does: `{ terminal }` goes to
// that agent, `{ url }` opens the page.
//
// Its only import has no imports of its own, so it runs under plain Node for
// tests. `name` gives a ship's display name; callers pass `label` from
// fleet.js.
import { PR_TROUBLE } from "./prwords.js";

const BEACON_TROUBLE = { failed: "CI failed", conflicts: "merge conflicts", changes: "changes requested" };

function oldestFirst(a, b) {
  return (a.since ?? Infinity) - (b.since ?? Infinity);
}

function samePr(pr, beacon) {
  return pr.url && beacon.url ? pr.url === beacon.url : pr.number === beacon.number;
}

export function attentionQueue({ fleet, prs = {}, beacons = {}, reviews = [], name = (a) => a.tab_name }) {
  const ship = (a, kind, detail) => ({ kind, title: name(a), detail, go: { terminal: a.address } });
  const blocked = fleet.filter((a) => a.status === "blocked").sort(oldestFirst);
  const done = fleet.filter((a) => a.status === "done").sort(oldestFirst);
  // A ship shows once, for its most urgent reason.
  const troubled = fleet.filter((a) => (a.status === "working" || a.status === "idle") && prs[a.address]?.trouble && !prs[a.address].merged);
  const shipPrs = fleet.map((a) => prs[a.address]).filter(Boolean);
  // A beacon on a PR a ship is on is left to that ship.
  const failing = Object.values(beacons)
    .filter((b) => BEACON_TROUBLE[b.kind] && !shipPrs.some((pr) => samePr(pr, b)));
  const owed = [...reviews].sort((a, b) => String(a.requestedAt).localeCompare(String(b.requestedAt)));
  return [
    ...blocked.map((a) => ship(a, "blocked", "red alert")),
    ...done.map((a) => ship(a, "done", "delivered, awaiting review")),
    ...troubled.map((a) => ship(a, "pr", `PR #${prs[a.address].number} ${PR_TROUBLE[prs[a.address].trouble]}`)),
    ...failing.map((b) => ({ kind: "beacon", title: b.sector, detail: `PR #${b.number} ${BEACON_TROUBLE[b.kind]}`, go: { url: b.url } })),
    ...owed.map((r) => ({ kind: "review", title: r.title, detail: `review ${r.repo}#${r.number} for ${r.author}`, go: { url: r.url } })),
  ];
}
