import { ghRest } from "./github.js";

// Your GitHub inbox: unread notifications, minus review requests, which dock
// at L1LY as couriers already. The scene polls `gh` and shares the list under
// this key, so the top bar and TAD-OHW see the same notifications.
export const INBOX_KEY = "flotilla.inbox";
// GitHub asks clients to check notifications at most once a minute. Checks
// are conditional, so one where nothing changed is free.
export const INBOX_POLL_MS = 60000;
export const NOTIFICATIONS_URL = "https://github.com/notifications";

// GitHub gives a notification's subject as an API url, like
// https://api.github.com/repos/o/r/pulls/123. This is the page for it in the
// browser. Subjects without a page of their own, like a check suite, open the
// notifications page.
export function browserUrl(apiUrl) {
  const found = apiUrl?.match(/^https:\/\/api\.github\.com\/repos\/([^/]+\/[^/]+)\/(pulls|issues)\/(\d+)$/);
  if (!found) return NOTIFICATIONS_URL;
  const [, repo, kind, number] = found;
  return `https://github.com/${repo}/${kind === "pulls" ? "pull" : "issues"}/${number}`;
}

// Asks GitHub for up to 50 unread notifications, newest first, including
// review requests, which the scene uses to refresh the couriers. `changed` is
// false when GitHub said nothing changed. No `gh` or no network means null,
// so the list from before stays.
export async function fetchNotifications() {
  const read = await ghRest("notifications?per_page=50");
  if (!read) return null;
  return { changed: read.changed, all: read.body.map((n) => ({
      id: n.id,
      reason: n.reason,
      type: n.subject.type,
      title: n.subject.title,
      repo: n.repository.full_name,
      url: browserUrl(n.subject.url),
      updatedAt: n.updated_at,
    })) };
}

// The inbox list: everything but review requests, which dock at L1LY.
export function inboxFrom(all) {
  return all.filter((n) => n.reason !== "review_requested");
}
