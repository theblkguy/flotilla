import { exec } from "herdr";
import { findBase } from "./drift.js";
import { ghRest } from "./github.js";

// Whether CI passes on each repo's default branch. The scene asks once per
// repo, however many sectors share it, and shares the results by remote url
// under this key, so the map's banner and TAD-OHW see the same states.
export const MAINCI_KEY = "flotilla.main-ci";
// Checks are conditional, so one where no run changed is free.
export const MAINCI_POLL_MS = 180000;

const FAILED = new Set(["failure", "timed_out", "startup_failure"]);

function run(sector, program, args) {
  return exec(program, args, { cwd: sector.folder, timeout: 20000 }).catch(() => null);
}

// The repo a sector's folder belongs to: its origin url, which is the same
// for every clone and worktree, and its short name. Null without an origin.
export async function fetchRepo(sector) {
  const read = await run(sector, "git", ["remote", "get-url", "origin"]);
  const url = read && read.code === 0 ? read.stdout.trim() : "";
  if (!url) return null;
  return { key: url, name: url.replace(/\.git$/, "").split(/[/:]/).pop() };
}

// Judges the newest commit that has a finished run which wasn't skipped. Many
// workflows skip themselves on the default branch, so a commit with only
// skipped runs says nothing about CI. Red when any of its runs failed, running
// while some are still going, else green. Runs come newest first.
export function judgeRuns(runs) {
  const judged = runs.find((r) => r.status === "completed" && r.conclusion !== "skipped")?.headSha;
  if (!judged) return null;
  const real = runs.filter((r) => r.headSha === judged && r.conclusion !== "skipped");
  const failed = real.filter((r) => FAILED.has(r.conclusion));
  if (failed.length) return { state: "red", failed: [...new Set(failed.map((r) => r.workflowName))], url: failed[0].url };
  return { state: real.some((r) => r.status !== "completed") ? "running" : "green", failed: [], url: real[0].url };
}

// Asks GitHub for the latest CI runs on a sector's default branch. No repo, no
// `gh`, no network or no runs all mean null.
export async function fetchMainCi(sector) {
  const base = await findBase(sector);
  if (!base) return null;
  const branch = base.replace(/^origin\//, "");
  const repo = await fetchRepo(sector);
  const slug = repo?.key.match(/github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/);
  if (!slug) return null;
  const read = await ghRest(`repos/${slug[1]}/${slug[2]}/actions/runs?branch=${encodeURIComponent(branch)}&per_page=20`);
  if (!read) return null;
  const runs = read.body.workflow_runs.map((r) => ({ conclusion: r.conclusion, status: r.status, workflowName: r.name, url: r.html_url, headSha: r.head_sha, createdAt: r.created_at }));
  const judged = judgeRuns(runs);
  return judged ? { branch, ...judged } : null;
}
