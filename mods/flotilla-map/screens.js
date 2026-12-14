import { hc } from "herdr";

// The scene reads the bottom of each agent's screen once per poll, and every
// screen feature works from that one read: the helpers Claude Code runs in
// its session (subagents.js), how much context it has left, whether the
// screen has stopped changing, and messages other agents sent it.
// Working agents are read every poll; the rest every minute, for fuel and
// comms only.
export const SCREEN_POLL_MS = 5000;
export const RESTING_READ_MS = 60000;
const READ_LINES = "40";

// Health per ship: { [address]: { context, stalledFor, shell } }. context is
// the percent left before auto-compact, or null when the screen doesn't show
// it. stalledFor is how long a working ship's screen has looked the same, in
// whole minutes as ms, or null under STALL_MS. shell is the command a working
// ship is running in its shell right now, or null.
export const SCREENS_KEY = "flotilla.screens";
export const STALL_MS = 10 * 60000;

// Messages agents sent each other with `hc send`, oldest first:
// [{ from, to, text, at }].
export const COMMS_KEY = "flotilla.comms";
export const COMMS_MAX = 20;
export const COMMS_KEEP_MS = 10 * 60000;
const COMMS_TEXT = 60;

export async function readScreen(address) {
  const read = await hc(["read", address, "--lines", READ_LINES]).catch(() => null);
  return read && read.code === 0 ? read.stdout : null;
}

// Claude Code shows context in the footer under its input box, as one of
// "12% until auto-compact", "auto-compact next", "Context low (8% remaining)",
// "40% context used" (with auto-compact off) or, in older versions,
// "Context left until auto-compact: 7%". Only the footer counts, so a
// message that quotes these words doesn't.
const RULE = /^\s*─{10,}/;
const CONTEXT = /(\d{1,3})% until auto-compact|auto-compact next|Context low \((\d{1,3})% remaining\)|(\d{1,3})% context used|Context left until auto-compact: (\d{1,3})%/g;

export function contextLeft(text) {
  const lines = text.split("\n");
  let rule = -1;
  lines.forEach((line, i) => {
    if (RULE.test(line)) rule = i;
  });
  if (rule < 0) return null;
  let left = null;
  for (const match of lines.slice(rule + 1).join("\n").matchAll(CONTEXT)) {
    const [, until, low, used, older] = match;
    if (used !== undefined) left = 100 - Number(used);
    else left = Number(until ?? low ?? older ?? 0);
  }
  return left === null ? null : Math.max(0, Math.min(100, left));
}

// The shell command Claude Code is running right now, or null. A running
// command is the last tool block above the input box, shown as
//   ⏺ Running npm test · 3s
//     ⎿  $ npm test (4s)
//        (ctrl+b to run in background)
// or, in older versions, as "⏺ Bash(npm test)" over "⎿  Running…".
// Finished commands lose the ctrl+b hint and the "Running…" line.
const TOOL = /^\s*[⏺●]\s/;
const SHELL_HINT = /ctrl\+b to run in background/;
const SHELL_HEAD = /^\s*[⏺●]\s+(?:Running\s+(.+?)\s+·\s+\d|Bash\((.+)\)\s*$)/;
const SHELL_RUNNING = /^\s*⎿\s+Running…/;
const SHELL_LINE = /^\s*⎿\s+\$\s+(.+?)(?:\s+\(\d[^)]*\))?\s*$/;
const SHELL_TEXT = 60;

export function shellCommand(text) {
  const lines = text.split("\n");
  const rules = [];
  lines.forEach((line, i) => {
    if (RULE.test(line)) rules.push(i);
  });
  // The input box sits between the last two rules.
  const end = rules.length >= 2 ? rules[rules.length - 2] : rules[0] ?? lines.length;
  let start = -1;
  for (let i = 0; i < end; i++) if (TOOL.test(lines[i])) start = i;
  if (start < 0) return null;
  const block = lines.slice(start, end);
  const head = block[0].match(SHELL_HEAD);
  const live = block.some((line) => SHELL_HINT.test(line)) || (head?.[2] !== undefined && block.some((line) => SHELL_RUNNING.test(line)));
  if (!live) return null;
  const full = block.map((line) => line.match(SHELL_LINE)).find(Boolean)?.[1];
  const command = (full ?? head?.[1] ?? head?.[2] ?? "a command").replace(/\s+/g, " ").trim();
  return command.length > SHELL_TEXT ? `${command.slice(0, SHELL_TEXT - 1)}…` : command;
}

// The screen with what changes while nothing is happening taken out: hc's own
// notes, the spinner line ("✻ Crystallizing… (4m 14s · ↓ 9.2k tokens)"),
// elapsed times, token counts and the context footer. What's left changes
// only when the agent shows something new.
const SPINNER = /^\s*[^\w\s]\s+\w+…/;
const DURATION = /\b\d+(?:\.\d+)?\s*(?:ms|[hms])\b/g;
const TOKENS = /[↑↓]?\s*\d+(?:\.\d+)?k?\s*tokens?/gi;

export function cleanScreen(text) {
  return text.split("\n")
    .filter((line) => !line.startsWith("[hc]") && !SPINNER.test(line))
    .map((line) => line.replace(CONTEXT, "").replace(TOKENS, "").replace(DURATION, "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

// A short fingerprint of a screen, so the scene keeps a number per ship
// rather than its whole screen.
export function screenHash(text) {
  let n = 2166136261;
  for (let i = 0; i < text.length; i++) n = Math.imul(n ^ text.charCodeAt(i), 16777619);
  return n >>> 0;
}

// Claude Code shows a message from another agent as a prompt line starting
// `<hc from="t7">` or `<hc from="t7 lead" reach="...">`, then its text.
// The sender is the first word of `from`.
const MESSAGE = /^\s*(?:❯\s*)?<hc from="([^"\s]+)[^"]*"[^>]*>(.*)$/;

export function messagesFrom(text, to) {
  const lines = text.split("\n");
  const found = [];
  lines.forEach((line, i) => {
    const match = line.match(MESSAGE);
    if (!match || match[1] === to) return;
    const rest = match[2].replace(/<\/hc>.*$/, "").trim();
    const first = rest || (lines.slice(i + 1).find((l) => l.trim()) ?? "").replace(/<\/hc>.*$/, "").trim();
    found.push({ from: match[1], to, text: first.replace(/\s+/g, " ").slice(0, COMMS_TEXT) });
  });
  return found;
}

export function commsKey(m) {
  return `${m.from}>${m.to}>${m.text}`;
}

// Adds messages not already seen to the feed and drops old ones. `seen` maps
// each message's key to when it was last on a screen, so a message that stays
// on screen is added once; it is forgotten after COMMS_KEEP_MS off screen. A
// message marked `baseline` (on an agent's first read, so maybe old) is only
// marked seen.
export function mergeComms(feed, seen, found, now) {
  const next = feed.filter((m) => now - m.at <= COMMS_KEEP_MS);
  for (const { baseline, ...m } of found) {
    const key = commsKey(m);
    if (!seen.has(key) && !baseline) next.push({ ...m, at: now });
    seen.set(key, now);
  }
  for (const [key, at] of seen) {
    if (now - at > COMMS_KEEP_MS) seen.delete(key);
  }
  return next.slice(-COMMS_MAX);
}
