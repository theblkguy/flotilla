import { exec } from "herdr";
import { FEEDBACK_KEPT, checkFailed, feedbackFrom, myLogin } from "./beacons.js";
import { gh } from "./github.js";
import { PR_STAGE, PR_TROUBLE } from "./prwords.js";

// Each ship's pull request: the PR for the branch its agent's pane is on.
// The scene asks GitHub once per folder and branch the ships are on, and
// shares the answers by ship under this key.
export const PRS_KEY = "flotilla.prs";
// The scene looks for due PRs this often; each PR is only asked about when
// it's due (see prFor).
export const PRS_POLL_MS = 30000;
// How long a PR's answer is trusted before asking again: soonest while it's
// queued to merge with nothing holding it up (so the merge is news within a
// couple of minutes), soon while its checks run, slowly once it's settled,
// and slowest for a branch without one. A notification about the PR, or a
// ship landing on a new branch, asks at once.
const RECHECK_MS = { queued: 2 * 60000, running: 3 * 60000, settled: 10 * 60000, none: 15 * 60000 };
// Branches that never have a PR of their own.
const MAIN_BRANCHES = new Set(["main", "master", "develop", "trunk"]);

export function hasOwnPr(branch) {
  return Boolean(branch) && !MAIN_BRANCHES.has(branch);
}

// How far along a PR is, as a step from 1 to 4 (draft, in review, approved,
// mergeable) or "merged", and what's holding it up, if anything: merge
// conflicts, changes requested or failing checks. Also who has commented or
// reviewed (anyone but you), and whether auto-merge is on. Null for a closed
// PR.
export function stageFrom(pr, me) {
  const feedback = feedbackFrom(pr, me);
  const said = { count: feedback.length, recent: feedback.slice(0, FEEDBACK_KEPT) };
  if (pr.state === "MERGED") return { number: pr.number, url: pr.url, step: 4, merged: true, trouble: null, queued: null, feedback: said };
  if (pr.state !== "OPEN") return null;
  const checks = pr.statusCheckRollup ?? [];
  const failing = checks.some(checkFailed);
  const trouble = pr.mergeable === "CONFLICTING" ? "conflicts"
    : pr.reviewDecision === "CHANGES_REQUESTED" ? "changes"
    : failing ? "checks"
    : null;
  const approved = pr.reviewDecision === "APPROVED";
  const step = pr.isDraft ? 1 : !approved ? 2 : pr.mergeStateStatus === "CLEAN" && !trouble ? 4 : 3;
  const queued = pr.autoMergeRequest ? { by: "auto-merge" } : null;
  return { number: pr.number, url: pr.url, step, merged: false, trouble, queued, feedback: said };
}

// A PR's place in its repo's merge queue, if the repo uses one. The `gh` CLI
// doesn't report it, so this asks GitHub's GraphQL API, at most once per
// RECHECK_MS.queued for each PR (ships and beacons on one PR share it). Null
// when it isn't queued or the call fails. Finding it queued makes the PR's
// next check come sooner.
const queueSpots = new Map();

export async function mergeQueueSpot(url, number) {
  const known = queueSpots.get(url);
  const now = Date.now();
  if (known && now - known.at < RECHECK_MS.queued) return known.spot;
  const repo = url.match(/github\.com\/([^/]+)\/([^/]+)\//);
  if (!repo) return null;
  const query = `query { repository(owner: "${repo[1]}", name: "${repo[2]}") { pullRequest(number: ${number}) { mergeQueueEntry { position } } } }`;
  const read = await gh(["api", "graphql", "-f", `query=${query}`]);
  if (!read || read.code !== 0) return known?.spot ?? null;
  const entry = JSON.parse(read.stdout)?.data?.repository?.pullRequest?.mergeQueueEntry;
  const spot = entry ? { by: "merge queue", position: entry.position } : null;
  queueSpots.set(url, { spot, at: now });
  if (spot) {
    for (const cached of cache.values()) {
      if (cached.raw?.url === url) cached.nextAt = Math.min(cached.nextAt, now + RECHECK_MS.queued);
    }
  }
  return spot;
}

// The PR for each repo and branch, shared by sector beacons and ships, so a
// branch is asked about once however many look at it. Keyed by the folder's
// origin url (local git, free) and the branch, so worktrees share an entry.
const cache = new Map();
const remotes = new Map();

async function remoteOf(folder) {
  if (!remotes.has(folder)) {
    const read = await exec("git", ["remote", "get-url", "origin"], { cwd: folder, timeout: 10000 }).catch(() => null);
    remotes.set(folder, read && read.code === 0 ? read.stdout.trim() : folder);
  }
  return remotes.get(folder);
}

const PR_FIELDS = "number,url,state,isDraft,reviewDecision,mergeable,mergeStateStatus,statusCheckRollup,autoMergeRequest,comments,reviews";

// The raw `gh pr view` answer for a branch, asking GitHub only when it's due.
// Null when the branch has no PR.
export async function prFor(folder, branch) {
  const key = `${await remoteOf(folder)}\n${branch}`;
  const known = cache.get(key);
  const now = Date.now();
  if (known && !known.due && now < known.nextAt) return known.raw;
  const read = await gh(["pr", "view", branch, "--json", PR_FIELDS], { cwd: folder });
  // A failed call keeps the last answer and tries again on the next pass.
  if (!read) return known?.raw ?? null;
  const raw = read.code === 0 ? JSON.parse(read.stdout) : null;
  const running = (raw?.statusCheckRollup ?? []).some((c) => (c.__typename === "CheckRun" && c.status !== "COMPLETED") || c.state === "PENDING");
  const wait = !raw ? RECHECK_MS.none : aboutToMerge(raw) ? RECHECK_MS.queued : running ? RECHECK_MS.running : RECHECK_MS.settled;
  cache.set(key, { raw, due: false, nextAt: now + wait });
  return raw;
}

// Queued to merge (auto-merge, or a place in a merge queue) with nothing
// holding it up but checks. Auto-merge can wait days for a review, and that
// isn't worth checking often.
function aboutToMerge(raw) {
  if (raw.state !== "OPEN") return false;
  if (!raw.autoMergeRequest && !queueSpots.get(raw.url)?.spot) return false;
  return raw.reviewDecision !== "REVIEW_REQUIRED" && raw.reviewDecision !== "CHANGES_REQUESTED" && raw.mergeable !== "CONFLICTING";
}

// A notification about this PR: ask about it on the next pass.
export function markPrDue(url) {
  for (const entry of cache.values()) {
    if (entry.raw?.url === url) entry.due = true;
  }
}

// The PR for a branch in a folder, with its stage. Null without one. An
// approved PR may also be waiting in a merge queue, so that's checked too.
export async function fetchPr(cwd, branch) {
  const me = await myLogin();
  const raw = await prFor(cwd, branch);
  const pr = raw && stageFrom(raw, me);
  if (pr && !pr.merged && !pr.queued && pr.step >= 3) pr.queued = await mergeQueueSpot(pr.url, pr.number);
  return pr;
}


// The PR line in a ship's tooltip.
export function prLine(pr) {
  if (pr.merged) return `PR #${pr.number} merged`;
  const queued = pr.queued ? `, queued to merge (${pr.queued.by}${pr.queued.position ? ` position ${pr.queued.position}` : ""})` : "";
  return `PR #${pr.number} ${PR_STAGE[pr.step]}${pr.trouble ? `, ${PR_TROUBLE[pr.trouble]}` : ""}${queued}`;
}

// What TAD-OHW says when a ship's PR moves: out of draft, approved, ready,
// queued, merged, held up or clear again, and new comments. `name` is the
// ship. Null when nothing worth saying changed.
export function prReports(before, now, name) {
  const pr = `PR #${now.number}`;
  const out = [];
  if (now.merged && !before.merged) {
    out.push({ kind: "done", text: `[${name}: ${pr} merged.]`, say: `Merged. ${name}.` });
    return out;
  }
  if (now.trouble && now.trouble !== before.trouble) {
    const words = { conflicts: "has merge conflicts", changes: "changes requested", checks: "checks failing" }[now.trouble];
    out.push({ kind: "blocked", text: `[${name}: ${pr} ${words}.]`, say: `${words.charAt(0).toUpperCase()}${words.slice(1)}. ${name}.` });
  } else if (!now.trouble && before.trouble) {
    out.push({ kind: "working", text: `[${name}: ${pr} is clear again.]` });
  }
  if (now.step > before.step) {
    const approver = now.feedback?.recent.find((f) => f.kind === "approval")?.who;
    const words = { 2: "is out of draft and in review", 3: `was approved${approver ? ` by ${approver}` : ""}`, 4: "is ready to merge" }[now.step];
    out.push({ kind: now.step >= 3 ? "done" : "working", text: `[${name}: ${pr} ${words}.]`, say: now.step >= 3 ? `Pull request ${now.step === 4 ? "ready" : "approved"}. ${name}.` : undefined });
  }
  if (now.queued && !before.queued) out.push({ kind: "working", text: `[${name}: ${pr} queued to merge.]` });
  const seen = before.feedback?.recent[0]?.at ?? "";
  const fresh = (now.feedback?.recent ?? []).filter((f) => f.at > seen && (f.kind === "comment" || f.kind === "review"));
  if (fresh.length) {
    const who = [...new Set(fresh.map((f) => f.who))].join(", ");
    out.push({ kind: "working", text: `[${name}: ${fresh.length} new ${fresh.length === 1 ? "comment" : "comments"} on ${pr} from ${who}.]`, say: `New comments. ${name}.` });
  }
  return out;
}
