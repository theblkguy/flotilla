import { exec } from "herdr";

// Pull request beacons on stations: what GitHub says about the PR for each
// sector's branch. The scene polls `gh` and shares the result under this key,
// so TAD-OHW can announce changes and every role sees the same beacons.
export const BEACONS_KEY = "flotilla.beacons";
export const POLL_MS = 90000;

const FAILED_RUNS = new Set(["FAILURE", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"]);
const FAILED_STATES = new Set(["FAILURE", "ERROR"]);
const PENDING_STATES = new Set(["PENDING", "EXPECTED"]);
// A CI report lists at most this many failed checks.
const FAILURES_SHOWN = 6;

function checkFailed(c) {
  return FAILED_RUNS.has(c.conclusion) || FAILED_STATES.has(c.state);
}

// One beacon from `gh pr view --json`. Checks come as CheckRuns (status and
// conclusion) or older StatusContexts (state).
export function beaconFrom(pr) {
  if (pr.state !== "OPEN") return null;
  const checks = pr.statusCheckRollup ?? [];
  const failures = checks
    .filter(checkFailed)
    .slice(0, FAILURES_SHOWN)
    .map((c) => ({ name: c.name ?? c.context ?? "check", url: c.detailsUrl ?? c.targetUrl ?? pr.url }));
  const running = checks.some((c) => (c.__typename === "CheckRun" && c.status !== "COMPLETED") || PENDING_STATES.has(c.state));
  const kind = failures.length ? "failed" : running ? "running" : pr.reviewDecision === "APPROVED" ? "ready" : "review";
  return { kind, number: pr.number, url: pr.url, failures };
}

// Asks GitHub about the open PR for a sector's branch. No PR, no repo, no `gh`
// or no network all mean no beacon.
export async function fetchBeacon(sector) {
  const read = await exec(
    "gh",
    ["pr", "view", sector.branch, "--json", "number,state,reviewDecision,url,statusCheckRollup"],
    { cwd: sector.folder, timeout: 20000 },
  ).catch(() => null);
  if (!read || read.code !== 0) return null;
  return beaconFrom(JSON.parse(read.stdout));
}

export const BEACON_WORDS = { review: "IN REVIEW", running: "CHECKS…", failed: "CI FAILED", ready: "READY" };
