import { exec } from "herdr";

// Drift at a station: how far its sector's branch is behind the default
// branch, and whether merging the default branch in would conflict. Git only
// knows the default branch as of your last fetch, and this never fetches. The
// scene polls git and shares the result under this key, so every role sees the
// same tags.
export const DRIFT_KEY = "flotilla.drift";
export const DRIFT_POLL_MS = 120000;
// Fewer commits behind than this is normal day-to-day drift, so no tag.
const BEHIND_SHOWN_AT = 10;

function git(sector, args) {
  return exec("git", args, { cwd: sector.folder, timeout: 15000 }).catch(() => null);
}

// The number of conflicted files from `git merge-tree --write-tree
// --name-only --no-messages`: exit code 1 lists them after the tree's OID
// line, exit code 0 means a clean merge. Anything else is unknown, so it
// claims no conflicts.
export function conflictsFrom(result) {
  if (!result || result.code !== 1) return 0;
  const [, ...paths] = result.stdout.split("\n").map((line) => line.trim()).filter(Boolean);
  return new Set(paths).size;
}

// The default branch as `origin/<name>`: origin/HEAD when the clone has it,
// else origin/main or origin/master. Null when there is none.
export async function findBase(sector) {
  const head = await git(sector, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
  if (head && head.code === 0 && head.stdout.trim()) return head.stdout.trim();
  for (const base of ["origin/main", "origin/master"]) {
    const found = await git(sector, ["rev-parse", "--verify", "--quiet", base]);
    if (found && found.code === 0) return base;
  }
  return null;
}

// Asks git how far a sector's branch has drifted from the default branch.
// No repo, no git, no origin default branch, or being on the default branch
// itself all mean no drift.
export async function fetchDrift(sector) {
  const base = await findBase(sector);
  if (!base || sector.branch === base.replace(/^origin\//, "")) return null;
  const behind = await git(sector, ["rev-list", "--count", `HEAD..${base}`]);
  if (!behind || behind.code !== 0) return null;
  const merge = await git(sector, ["merge-tree", "--write-tree", "--name-only", "--no-messages", "HEAD", base]);
  return { behind: Number(behind.stdout.trim()), conflicts: conflictsFrom(merge), base };
}

// The tag a station shows for its drift, or null when there's nothing worth
// saying. Conflicts come first, since they block a clean merge.
export function driftTag(drift) {
  if (!drift) return null;
  const branch = drift.base.replace(/^origin\//, "");
  if (drift.conflicts > 0) {
    return {
      kind: "conflicts",
      text: "⚠ CONFLICTS",
      tip: `Merging ${drift.base} would conflict in ${drift.conflicts} ${drift.conflicts === 1 ? "file" : "files"}`,
    };
  }
  if (drift.behind >= BEHIND_SHOWN_AT) {
    return {
      kind: "behind",
      text: `⟲ ${drift.behind} BEHIND`,
      tip: `${drift.behind} commits behind ${drift.base} as of your last fetch · rebase or merge ${branch} before you open a PR`,
    };
  }
  return null;
}
