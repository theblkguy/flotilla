// A made-up fleet for previews and testing, shown when the layout's
// "Demo fleet" option is on. Every 8 seconds is a new phase: statuses move
// along each ship's cycle and helpers come and go, so every pose, alert,
// delivery, launch and departure shows up without starting real agents.
// It is a fixed cycle, not random, so the same phase always looks the same.

import { layoutOptions } from "herdr";

export const PHASE_MS = 8000;
// Shared key the scene sets each phase, so every role redraws together.
export const PHASE_KEY = "flotilla.demo-phase";

const BASE_SECTORS = [
  { id: "demo-s1", name: "web-app", missions: ["fix login", "billing export", "review pr"] },
  { id: "demo-s2", name: "docs", missions: ["release notes", "search page"] },
  { id: "demo-s3", name: "infra", missions: ["db upgrade", "ci cache"] },
  { id: "demo-s4", name: "labs", missions: ["prototype", "a very long mission name for truncation"] },
];
// The "Busy demo fleet" option adds these, for a crowded day: 8 sectors and
// 23 ships, to check placement, labels and speed hold up.
const BUSY_SECTORS = [
  { id: "demo-s5", name: "api", missions: ["rate limits", "webhooks", "pagination", "auth tokens"] },
  { id: "demo-s6", name: "mobile", missions: ["push alerts", "offline mode", "dark mode", "crash fix"] },
  { id: "demo-s7", name: "data", missions: ["nightly export", "dedupe users", "metrics"] },
  { id: "demo-s8", name: "design system", missions: ["buttons", "tokens", "icons"] },
];

function sectorList() {
  return layoutOptions().demo_busy === true ? [...BASE_SECTORS, ...BUSY_SECTORS] : BASE_SECTORS;
}

// Each ship's status cycle; ships start at different points in it.
const CYCLE = ["working", "working", "done", "idle", "working", "blocked", "working", "idle"];
// Ships that come and go: present only in some phases.
const TRANSIENT = new Set(["demo-s3-1", "demo-s4-1"]);

// Branches for a few ships, so formations show: fix login and review pr
// share ticket 4331, and db upgrade flies with ci cache while it's present.
const DEMO_BRANCHES = {
  "demo-s1-0": "fix/4331-login-redirect",
  "demo-s1-2": "review/4331-login-redirect",
  "demo-s3-0": "chore/4325-db-upgrade",
  "demo-s3-1": "chore/4325-ci-cache",
};

// labs goes quiet for four phases out of eight: its ships dock and its
// beacon and pull requests go still, so it collapses on the map and opens
// again.
const QUIET_SECTOR = "demo-s4";

function quietNow(sectorId, p) {
  return sectorId === QUIET_SECTOR && p % 8 >= 4;
}

const URGENCY = { blocked: 3, done: 2, working: 1, idle: 0 };

function mostUrgent(statuses) {
  return statuses.reduce((best, s) => (best === null || URGENCY[s] > URGENCY[best] ? s : best), null);
}

const DEMO_AGENTS = [
  { app: "claude-code", program: { key: "claude", name: "Claude Code" } },
  { app: "codex", program: { key: "codex", name: "Codex" } },
  { app: "claude-code", program: { key: "claude", name: "Claude Code" } },
  { app: "pi", program: { key: "pi", name: "pi" } },
];

export function phase(now) {
  return Math.floor(now / PHASE_MS);
}

export function demoFleet(now) {
  const p = phase(now);
  const agents = [];
  sectorList().forEach((sector, si) => {
    sector.missions.forEach((mission, mi) => {
      const address = `${sector.id}-${mi}`;
      if (TRANSIENT.has(address) && (p + si) % 4 === 0) return;
      const status = quietNow(sector.id, p) ? "idle" : CYCLE[(p + si * 3 + mi * 2) % CYCLE.length];
      agents.push({
        address,
        demo: true,
        pane: `${address}-pane`,
        space: sector.id,
        space_name: sector.name,
        tab: `${address}-tab`,
        tab_index: mi + 1,
        tab_name: mission,
        status,
        since: (p - ((si + mi) % 3)) * PHASE_MS,
        // Higher for a more recent change, like Herdr's own seq.
        seq: (p - ((si + mi) % 3)) * 100 + si * 10 + mi,
        // A mixed fleet, so every ship class shows.
        ...DEMO_AGENTS[(si + mi) % DEMO_AGENTS.length],
        title: mission,
        branch: DEMO_BRANCHES[address] ?? null,
        pane_name: null,
        pinned: false,
        focused: false,
      });
    });
  });
  return agents;
}

export function demoSpaces(now) {
  const agents = demoFleet(now);
  return sectorList().map((sector, si) => {
    const crew = agents.filter((a) => a.space === sector.id);
    return {
      id: sector.id,
      index: si + 1,
      name: sector.name,
      named: true,
      active: si === 0,
      status: mostUrgent(crew.map((a) => a.status)),
      demo: true,
      tabs: sector.missions.map((mission, mi) => {
        const ship = crew.find((a) => a.tab === `${sector.id}-${mi}-tab`);
        return {
          id: `${sector.id}-${mi}-tab`,
          index: mi + 1,
          name: mission,
          named: true,
          active: si === 0 && mi === 0,
          status: ship ? ship.status : null,
        };
      }),
    };
  });
}

// Helpers for a few working ships: one to three, changing with the phase so
// escorts launch and return.
export function demoHelpers(now) {
  const p = phase(now);
  const helpers = [];
  for (const a of demoFleet(now)) {
    if (a.status !== "working") continue;
    const count = (p + a.tab_index + a.space.length) % 4;
    for (let i = 0; i < count; i++) {
      helpers.push({
        address: `${a.address}-h${i}`,
        parent: a.address,
        name: ["tests", "dev server", "reviewer"][i],
        state: "live",
        status: ["working", "running", "idle"][i],
      });
    }
    // Now and then a ship runs a helper inside its own session too.
    if ((p + a.tab_index) % 3 === 0) {
      helpers.push({ address: `${a.address}-agent`, parent: a.address, name: "Explore: Finding the billing export job", status: "working", kind: "agent" });
    }
  }
  return helpers;
}

// A beacon per demo sector, moving through review, checks, a failure, ready,
// queued to merge and merged, so every beacon and TAD-OHW's CI and merge
// announcements show up. "queued" is a ready PR with auto-merge on (even
// sectors) or a place in a merge queue (odd ones).
const BEACON_CYCLE = ["review", "running", "failed", "running", "changes", "review", "conflicts", "ready", "queued", "merged", null];
const DEMO_REVIEWERS = ["ada", "lin", "sam"];

export function demoBeacons(now) {
  const p = phase(now);
  const beacons = {};
  sectorList().forEach((sector, si) => {
    const step = BEACON_CYCLE[(p + si * 2) % BEACON_CYCLE.length];
    const kind = step === "queued" ? "ready" : step;
    const queued = step === "queued" ? (si % 2 ? { by: "merge queue", position: 2 } : { by: "auto-merge" }) : null;
    const failures = kind === "failed" ? [{ name: "test (1.18)", url: "" }, { name: "credo", url: "" }] : [];
    // A comment lands every couple of phases, so "new comments" shows too.
    const comments = Math.floor((p + si) / 2);
    const recent = [0, 1].map((k) => ({ who: kind === "changes" && k === 0 ? "ada" : DEMO_REVIEWERS[(comments - k + 3) % 3], at: String(comments - k).padStart(8, "0"), kind: kind === "changes" && k === 0 ? "changes" : "comment" }));
    if (kind && !quietNow(sector.id, p)) beacons[sector.id] = { kind, number: 4200 + si * 7, url: "", sector: sector.name, sectorId: sector.id, failures, queued, feedback: { count: comments, recent } };
  });
  return beacons;
}

// Cargo that piles up at each station and is secured every few phases, so
// the crates and the "cargo secured" line both show.
export function demoCargo(now) {
  const p = phase(now);
  const cargo = {};
  sectorList().forEach((sector, si) => {
    const step = (p + si) % 5;
    cargo[sector.id] = { files: step * 4, head: `a1b2c3${Math.floor((p + si) / 5) % 10}`, sector: sector.name };
  });
  return cargo;
}

// Review requests that come and go every three phases, two or three at a
// time, so the couriers and TAD-OHW's "review requested" line both show. They
// have waited different hours, so fresh, amber and red couriers all show, and
// one has new commits since your review.
const DEMO_REVIEWS = [
  { repo: "acme/web-app", number: 4310, title: "Stream rows in the billing export", author: "mira-k", hours: 3, updated: false },
  { repo: "acme/docs", number: 4318, title: "Release notes for 2.4", author: "devon-r", hours: 30, updated: false },
  { repo: "acme/infra", number: 4325, title: "Cache CI dependencies", author: "sam-ortiz", hours: 53, updated: false },
  { repo: "acme/web-app", number: 4331, title: "Fix the login redirect loop", author: "jules-p", hours: 8, updated: true },
];

export function demoReviews(now) {
  const step = Math.floor(phase(now) / 3);
  return Array.from({ length: 2 + (step % 2) }, (_, i) => {
    const { hours, ...pr } = DEMO_REVIEWS[(step + i) % DEMO_REVIEWS.length];
    const requestedAt = new Date(now - hours * 3600000).toISOString();
    return { ...pr, url: "", createdAt: requestedAt, updatedAt: requestedAt, requestedAt };
  }).sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
}

// One ship burns through its context and compacts back to full, and another
// sits a little low, so every fuel gauge color shows. Now and then a working
// ship's screen stops changing, so the stall light shows too. About a
// third of the working ships run a shell command, so shields show.
const FUEL_CYCLE = [70, 44, 31, 18, 8, 4, 92];
const DEMO_SHELL = ["mix test", "npm run build", "git rebase origin/main", "cargo check", "pytest -q"];

export function demoScreens(now) {
  const p = phase(now);
  const screens = {};
  for (const a of demoFleet(now)) {
    const context = a.address === "demo-s1-0" ? FUEL_CYCLE[p % FUEL_CYCLE.length] : a.address === "demo-s2-1" ? 22 : null;
    const stalled = a.status === "working" && (p + a.tab_index + a.space.length) % 5 === 0;
    const shellAt = p + a.tab_index * 2 + a.space.length;
    const shell = a.status === "working" && !stalled && shellAt % 3 === 0 ? DEMO_SHELL[shellAt % DEMO_SHELL.length] : null;
    screens[a.address] = { context, stalledFor: stalled ? (10 + (p % 4)) * 60000 : null, shell };
  }
  return screens;
}

// One sector falls further behind its default branch each phase, and another
// would conflict every few phases, so both drift tags show.
export function demoDrift(now) {
  const p = phase(now);
  const [, behind, , conflicted] = sectorList();
  const drift = { [behind.id]: { behind: 10 + (p % 6) * 3, conflicts: 0, base: "origin/main", sector: behind.name } };
  if (p % 3 === 0) drift[conflicted.id] = { behind: 4, conflicts: 2, base: "origin/main", sector: conflicted.name };
  return drift;
}

// What a demo ship on red alert is waiting on.
export const DEMO_PROMPT = {
  question: "Do you want to proceed?",
  context: ["Bash command", "mix ecto.migrate", "Run pending migrations"],
  options: [{ key: "1", label: "Yes" }, { key: "2", label: "Yes, and don't ask again for mix commands" }, { key: "3", label: "No, and tell Claude what to do differently (esc)" }],
};

// Demo ships' pull requests: a few have none, the rest show every stage and
// what can hold one up, moving along every few phases.
const DEMO_PR_STAGES = [
  null,
  { step: 1, merged: false, trouble: null },
  { step: 2, merged: false, trouble: null },
  { step: 2, merged: false, trouble: "changes" },
  { step: 3, merged: false, trouble: null },
  { step: 3, merged: false, trouble: "conflicts" },
  { step: 4, merged: false, trouble: null },
  { step: 4, merged: true, trouble: null },
];

export function demoPrs(now) {
  const p = phase(now);
  const prs = {};
  demoFleet(now).forEach((a, i) => {
    const stage = DEMO_PR_STAGES[(i + Math.floor(p / 3)) % DEMO_PR_STAGES.length];
    if (stage && !quietNow(a.space, p)) prs[a.address] = { ...stage, number: 4300 + i, url: "" };
  });
  return prs;
}

// A sample report for demo ships: messages newest first, as a real one is.
export const DEMO_TRANSMISSION = [
  { recap: false, text: "Ready for review. The export now streams rows instead of loading them all at once. Want me to open a PR?" },
  { recap: true, text: "Speeding up the billing export: it timed out on large accounts, so it streams rows now and all 214 tests pass." },
  { recap: false, text: "Ran the test suite: 214 passed, 0 failed." },
];

// GitHub notifications that come and go every four phases, one or two at a
// time, so the top bar's inbox and TAD-OHW's mention and assignment lines
// both show.
const DEMO_INBOX = [
  { reason: "mention", type: "Issue", title: "Search results skip archived projects", repo: "acme/web-app", number: 4302 },
  { reason: "assign", type: "Issue", title: "Write the release notes for 2.5 before Friday's cut", repo: "acme/docs", number: 4340 },
  { reason: "comment", type: "Issue", title: "CI cache misses on every Monday", repo: "acme/infra", number: 4347 },
  { reason: "mention", type: "PullRequest", title: "Prototype the new onboarding flow", repo: "acme/labs", number: 4352 },
];

export function demoInbox(now) {
  const step = Math.floor(phase(now) / 4);
  return Array.from({ length: 1 + (step % 2) }, (_, i) => {
    const n = DEMO_INBOX[(step + i) % DEMO_INBOX.length];
    return {
      id: `demo-${n.number}`,
      reason: n.reason,
      type: n.type,
      title: n.title,
      repo: n.repo,
      url: `https://github.com/${n.repo}/${n.type === "PullRequest" ? "pull" : "issues"}/${n.number}`,
      updatedAt: new Date((step + i) * 4 * PHASE_MS).toISOString(),
    };
  });
}

// web-app's main branch goes red for three phases out of every fifteen, so
// the map's banner and TAD-OHW's red and green lines both show.
export function demoMainCi(now) {
  const red = phase(now) % 15 >= 12;
  return {
    "demo-web-app": {
      branch: "main",
      state: red ? "red" : "green",
      failed: red ? ["Test and Deploy"] : [],
      url: "",
      repo: "web-app",
    },
  };
}

// fix login and billing export change the same files four phases out of
// every ten, so the collision line and TAD-OHW's two lines both show.
export function demoCollisions(now) {
  if (phase(now) % 10 < 6) return [];
  return [{ ships: ["demo-s1-0", "demo-s1-1"], files: ["lib/web_app/accounts.ex", "lib/web_app_web/router.ex"], count: 2 }];
}

// A made-up message between two demo ships every 20 seconds, kept 10 minutes
// and at most 20, oldest first, like the real list.
const COMMS_EVERY_MS = 20000;
const COMMS_KEPT = 20;
const DEMO_MESSAGES = [
  "Please push the flotilla repo when tests pass",
  "Login redirect is fixed on my branch, can you rebase?",
  "Review done: two comments on the export query",
  "Heads up: I'm changing the accounts schema",
  "CI cache is warm again, rerun your checks",
];

export function demoComms(now) {
  const newest = Math.floor(now / COMMS_EVERY_MS);
  // Ships that are always there, so a message keeps its sender and receiver.
  const ships = demoFleet(now).map((a) => a.address).filter((address) => !TRANSIENT.has(address));
  return Array.from({ length: COMMS_KEPT }, (_, i) => newest - COMMS_KEPT + 1 + i).map((k) => {
    const from = ships[(k * 3) % ships.length];
    const to = ships[(k * 3 + 1 + (k % 3)) % ships.length];
    return { from, to, text: DEMO_MESSAGES[k % DEMO_MESSAGES.length], at: k * COMMS_EVERY_MS };
  });
}
