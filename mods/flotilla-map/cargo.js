import { exec } from "herdr";

// Cargo at a station: the uncommitted changes in its sector's folder. The
// scene polls git and shares the result under this key, so TAD-OHW can say
// when cargo is secured and every role sees the same crates.
export const CARGO_KEY = "flotilla.cargo";
export const CARGO_POLL_MS = 30000;
// A crate stands for up to this many changed files, and a station shows at
// most this many crates.
const FILES_PER_CRATE = 5;
const MAX_CRATES = 3;

export function crates(files) {
  return Math.min(MAX_CRATES, Math.ceil(files / FILES_PER_CRATE));
}

// Asks git how many files have changed in a sector's folder, and where HEAD
// is. A folder that isn't a repo, or no git, means no cargo.
export async function fetchCargo(sector) {
  const options = { cwd: sector.folder, timeout: 10000 };
  const status = await exec("git", ["status", "--porcelain"], options).catch(() => null);
  if (!status || status.code !== 0) return null;
  const head = await exec("git", ["rev-parse", "--short", "HEAD"], options).catch(() => null);
  return {
    files: status.stdout.split("\n").filter((line) => line.trim()).length,
    head: head && head.code === 0 ? head.stdout.trim() : null,
  };
}
