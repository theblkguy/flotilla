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
      const status = CYCLE[(p + si * 3 + mi * 2) % CYCLE.length];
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

// A beacon per demo sector, moving through review, checks, a failure and
// ready, so every beacon and TAD-OHW's CI announcements show up.
const BEACON_CYCLE = ["review", "running", "failed", "running", "ready", null];

export function demoBeacons(now) {
  const p = phase(now);
  const beacons = {};
  sectorList().forEach((sector, si) => {
    const kind = BEACON_CYCLE[(p + si * 2) % BEACON_CYCLE.length];
    const failures = kind === "failed" ? [{ name: "test (1.18)", url: "" }, { name: "credo", url: "" }] : [];
    if (kind) beacons[sector.id] = { kind, number: 4200 + si * 7, url: "", sector: sector.name, sectorId: sector.id, failures };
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

// A sample report for demo ships: messages newest first, as a real one is.
export const DEMO_TRANSMISSION = [
  { recap: false, text: "Ready for review. The export now streams rows instead of loading them all at once. Want me to open a PR?" },
  { recap: true, text: "Speeding up the billing export: it timed out on large accounts, so it streams rows now and all 214 tests pass." },
  { recap: false, text: "Ran the test suite: 214 passed, 0 failed." },
];
