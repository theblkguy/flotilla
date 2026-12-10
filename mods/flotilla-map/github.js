import { exec } from "herdr";

// Every GitHub call Flotilla makes goes through here, so they can be counted
// against GitHub's hourly limit. REST reads are sent with the last answer's
// ETag: when nothing changed GitHub replies 304 Not Modified, which doesn't
// count against the limit, and the answer from before is used again.
const HOUR_MS = 3600000;
const counted = [];
const free = [];
const etags = new Map();

function note(list) {
  const now = Date.now();
  list.push(now);
  while (list.length && list[0] < now - HOUR_MS) list.shift();
}

// Calls in the last hour: how many counted against the limit, and how many
// were free 304s.
export function githubUsage() {
  const since = Date.now() - HOUR_MS;
  return { counted: counted.filter((t) => t >= since).length, free: free.filter((t) => t >= since).length };
}

// Runs `gh` with these arguments. Null when it can't start.
export function gh(args, options = {}) {
  note(counted);
  return exec("gh", args, { timeout: 20000, ...options }).catch(() => null);
}

// A REST read, sent conditionally. Returns { changed, body }, or null when
// the call failed and there's nothing from before.
export async function ghRest(path, options = {}) {
  const known = etags.get(path);
  const read = await exec("gh", ["api", "-i", ...(known ? ["-H", `If-None-Match: ${known.etag}`] : []), path], { timeout: 20000, ...options }).catch(() => null);
  if (!read) return null;
  if (read.code !== 0 && known && /HTTP 304/.test(`${read.stderr}${read.stdout}`)) {
    note(free);
    return { changed: false, body: known.body };
  }
  note(counted);
  if (read.code !== 0) return null;
  const text = read.stdout.replace(/\r\n/g, "\n");
  const split = text.indexOf("\n\n");
  const body = JSON.parse(text.slice(split + 2));
  const etag = text.slice(0, split).match(/^etag:\s*(.+)$/im)?.[1]?.trim();
  if (etag) etags.set(path, { etag, body });
  return { changed: true, body };
}
