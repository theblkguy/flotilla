import { gh } from "./github.js";

// Pull request beacons on stations: what GitHub says about the PR for each
// sector's branch. The scene polls `gh` and shares the result under this key,
// so TAD-OHW can announce changes and every role sees the same beacons.
export const BEACONS_KEY = "flotilla.beacons";

const FAILED_RUNS = new Set(["FAILURE", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"]);
const FAILED_STATES = new Set(["FAILURE", "ERROR"]);
const PENDING_STATES = new Set(["PENDING", "EXPECTED"]);
// A CI report lists at most this many failed checks.
const FAILURES_SHOWN = 6;

export function checkFailed(c) {
  return FAILED_RUNS.has(c.conclusion) || FAILED_STATES.has(c.state);
}

// The newest few comments and reviews kept on a beacon, so TAD-OHW can say
// who's new.
export const FEEDBACK_KEPT = 5;

// Comments and reviews on a PR from anyone but you, newest first, as
// { who, at, kind }. Inline review comments arrive as reviews.
export function feedbackFrom(pr, me) {
  const comments = (pr.comments ?? []).map((c) => ({ who: c.author?.login, at: c.createdAt, kind: "comment" }));
  const reviews = (pr.reviews ?? []).map((r) => ({ who: r.author?.login, at: r.submittedAt, kind: r.state === "CHANGES_REQUESTED" ? "changes" : r.state === "APPROVED" ? "approval" : "review" }));
  return [...comments, ...reviews]
    .filter((f) => f.who && f.at && f.who !== me)
    .sort((a, b) => (a.at < b.at ? 1 : -1));
}

// One beacon from `gh pr view --json`. Checks come as CheckRuns (status and
// conclusion) or older StatusContexts (state). The most urgent state wins:
// failing checks, then merge conflicts, then changes requested.
export function beaconFrom(pr, me) {
  if (pr.state !== "OPEN") return null;
  const checks = pr.statusCheckRollup ?? [];
  const failures = checks
    .filter(checkFailed)
    .slice(0, FAILURES_SHOWN)
    .map((c) => ({ name: c.name ?? c.context ?? "check", url: c.detailsUrl ?? c.targetUrl ?? pr.url }));
  const running = checks.some((c) => (c.__typename === "CheckRun" && c.status !== "COMPLETED") || PENDING_STATES.has(c.state));
  const kind = failures.length ? "failed"
    : pr.mergeable === "CONFLICTING" ? "conflicts"
    : pr.reviewDecision === "CHANGES_REQUESTED" ? "changes"
    : running ? "running"
    : pr.reviewDecision === "APPROVED" ? "ready"
    : "review";
  const feedback = feedbackFrom(pr, me);
  return { kind, number: pr.number, url: pr.url, failures, feedback: { count: feedback.length, recent: feedback.slice(0, FEEDBACK_KEPT) } };
}

// Your GitHub login, asked once, so your own comments aren't news.
let login = null;

export async function myLogin() {
  if (login) return login;
  const read = await gh(["api", "user", "--jq", ".login"]);
  if (read && read.code === 0) login = read.stdout.trim();
  return login;
}

// The beacon for a sector's branch, from the shared PR cache in prs.js (so a
// ship on the same branch costs no second call). No PR, no repo, no `gh` or
// no network all mean no beacon.
export async function fetchBeacon(sector, prFor) {
  const me = await myLogin();
  const raw = await prFor(sector.folder, sector.branch);
  return raw ? beaconFrom(raw, me) : null;
}

export const BEACON_WORDS = { review: "IN REVIEW", running: "CHECKS…", failed: "CI FAILED", conflicts: "CONFLICTS", changes: "CHANGES REQ.", ready: "READY" };
