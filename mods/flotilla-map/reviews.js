import { gh } from "./github.js";
import { myLogin } from "./beacons.js";

// Review requests: open pull requests where someone asked for your review.
// They dock at L1LY as couriers. The scene polls `gh` and shares the list
// under this key, so the top bar and TAD-OHW see the same requests.
export const REVIEWS_KEY = "flotilla.reviews";
// A safety net: a review request also arrives as a notification, which
// refreshes the list at once.
export const REVIEWS_POLL_MS = 600000;

// A request turns amber after a day of waiting and red after two.
const HOUR = 3600000;
export const WAITING = { amber: 24 * HOUR, red: 48 * HOUR };

// Only the oldest few requests get the extra calls for when your review was
// asked and whether there are new commits, so each poll stays cheap.
const CHECKED = 10;

export function waitingLevel(ms) {
  if (ms >= WAITING.red) return "red";
  return ms >= WAITING.amber ? "amber" : "fresh";
}

// How long a request has waited, like "2d 3h", "5h" or "40m".
export function waitingFor(ms) {
  const hours = Math.floor(ms / HOUR);
  if (hours < 1) return `${Math.max(0, Math.floor(ms / 60000))}m`;
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

// When your review was last requested, from a pull request's timeline. Null
// when it was only requested from a team you're on.
export function requestedAt(timeline, login) {
  return timeline
    .filter((e) => e.event === "review_requested" && e.requested_reviewer?.login === login)
    .map((e) => e.created_at)
    .sort()
    .pop() ?? null;
}

// True when you've reviewed the pull request and a commit landed after your
// latest review.
export function updatedSinceReview(pr, login) {
  const reviewed = pr.reviews
    .filter((r) => r.author?.login === login && r.submittedAt)
    .map((r) => r.submittedAt)
    .sort()
    .pop();
  return Boolean(reviewed) && pr.commits.some((c) => c.committedDate > reviewed);
}

// Per request url: when your review was asked (read once while the request
// stays in the list), and whether it has new commits (read again only when
// the pull request's updatedAt moves).
const asked = new Map();
const updates = new Map();

async function readRequestedAt(pr, me) {
  const read = await gh(["api", `repos/${pr.repo}/issues/${pr.number}/timeline?per_page=100`, "--paginate", "--jq",
      '.[] | select(.event == "review_requested") | {event, created_at, requested_reviewer: {login: .requested_reviewer.login}}']);
  if (!read || read.code !== 0) return;
  const timeline = read.stdout.split("\n").filter(Boolean).map((line) => JSON.parse(line));
  asked.set(pr.url, requestedAt(timeline, me));
}

async function readUpdated(pr, me) {
  const read = await gh(["pr", "view", String(pr.number), "--repo", pr.repo, "--json", "reviews,commits"]);
  if (!read || read.code !== 0) return;
  updates.set(pr.url, { updatedAt: pr.updatedAt, updated: updatedSinceReview(JSON.parse(read.stdout), me) });
}

// Asks GitHub for the open pull requests waiting on your review, longest
// waiting first. No `gh` or no network means null, so the list from before
// stays.
export async function fetchReviews() {
  const read = await gh(["search", "prs", "--review-requested=@me", "--state=open", "--json", "number,title,url,repository,author,createdAt,updatedAt", "--limit", "20"]);
  if (!read || read.code !== 0) return null;
  const list = JSON.parse(read.stdout).map((pr) => ({
    repo: pr.repository.nameWithOwner,
    number: pr.number,
    title: pr.title,
    url: pr.url,
    author: pr.author.login,
    createdAt: pr.createdAt,
    updatedAt: pr.updatedAt,
  }));
  // A request that leaves the list is read afresh if it comes back.
  const live = new Set(list.map((pr) => pr.url));
  for (const cache of [asked, updates]) {
    for (const url of cache.keys()) if (!live.has(url)) cache.delete(url);
  }
  const me = await myLogin();
  if (me) {
    const oldest = [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(0, CHECKED);
    for (const pr of oldest) {
      if (!asked.has(pr.url)) await readRequestedAt(pr, me);
      if (updates.get(pr.url)?.updatedAt !== pr.updatedAt) await readUpdated(pr, me);
    }
  }
  return list
    .map((pr) => ({ ...pr, requestedAt: asked.get(pr.url) ?? pr.createdAt, updated: updates.get(pr.url)?.updated ?? false }))
    .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
}
