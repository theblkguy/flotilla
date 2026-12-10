import { hc } from "herdr";

// Helpers an agent runs inside its own session (Claude Code's background
// agents) have no terminal of their own, so Herdr doesn't list them. Claude
// Code shows them at the bottom of its screen, under "⏺ main", one line each:
//   ◯ general-purpose  Patching art.py sprite generator   1m 31s · ↓ 94.7k tokens
// The scene reads that list from each working agent and shares it under
// this key, so they fly as drones beside their ship.
export const SUBAGENTS_KEY = "flotilla.subagents";
export const SUBAGENTS_POLL_MS = 5000;

// Claude Code marks the list with any of these, depending on the version
// and which line is focused (seen: "⏺ main", "◯ general-purpose").
const MARK = "[○◌◯◐◑◒◓●◉⏺❯]";
const MAIN_LINE = new RegExp(`^\\s*${MARK}\\s+main\\s*$`);
const HELPER_LINE = new RegExp(`^\\s*${MARK}\\s+(\\S+)\\s{2,}(.+?)(?:\\s{2,}.*)?$`);

// The helpers listed under "main" at the bottom of a screen, as
// { name, task }. Empty when there's no such list.
export function subagentsFrom(text) {
  const lines = text.split("\n");
  let main = -1;
  lines.forEach((line, i) => {
    if (MAIN_LINE.test(line)) main = i;
  });
  if (main < 0) return [];
  const helpers = [];
  for (const line of lines.slice(main + 1)) {
    const match = line.match(HELPER_LINE);
    if (!match) break;
    helpers.push({ name: match[1], task: match[2].trim() });
  }
  return helpers;
}

export async function fetchSubagents(address) {
  const read = await hc(["read", address, "--lines", "12"]).catch(() => null);
  return read && read.code === 0 ? subagentsFrom(read.stdout) : [];
}
