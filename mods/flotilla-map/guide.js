import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, run, closeOverlay, openOverlay, setShared } from "herdr";
import { PIXEL, SPACE, colors } from "./tokens.js";
import { framed, button } from "./ui.js";
import { BEACON_WORDS } from "./beacons.js";

// Set once someone finishes or skips the tour, so it only opens by itself the
// first time. Shared state is saved across restarts and every copy sees it.
export const TOUR_DONE = "flotilla.tour-done";

const ART = "mods/flotilla-map";

export function openGuide() {
  openOverlay({ mod: "flotilla-map", props: { role: "guide" }, kind: "dialog", width: 640, height: 600 });
}

export function openTour() {
  openOverlay({ mod: "flotilla-map", props: { role: "tour" }, kind: "dialog", width: 560, height: 440 });
}

function sprite(name, w, h) {
  return image(`${ART}/${name}.svg`).w(w).h(h).flex_none();
}

// A row of the legend: a picture beside what it means.
function entry(t, picture, title, text) {
  const c = colors(t);
  return h_flex().gap(SPACE.two).items_center()
    .child(h_flex().w(108).flex_none().justify_center().child(picture))
    .child(v_flex().flex_1().min_w(0)
      .child(div().text_color(c.text).child(title))
      .child(div().text_color(c.quiet).child(text)));
}

function section(t, title, rows) {
  const c = colors(t);
  return v_flex().gap(SPACE.one)
    .child(div().text_color(c.heading).child(title))
    .child(framed(t, v_flex().gap(SPACE.one).p(SPACE.one).children(rows)));
}

function beaconSample(t, kind) {
  const c = colors(t);
  const color = { review: c.quiet, running: c.status.working, failed: c.status.blocked, conflicts: c.status.blocked, changes: c.status.blocked, ready: c.status.done }[kind];
  return h_flex().gap(SPACE.half).items_center().px(SPACE.half).border(1).border_color(color).text_color(color)
    .child(div().size(SPACE.one).bg(color)).child(BEACON_WORDS[kind]);
}

// A few dots of a link line, with a tag or a bright dot on it, as drawn
// between ships on the map.
function linkSample(color, middle) {
  const dots = (n) => [...Array(n)].map(() => div().size(2).flex_none().bg(color));
  return h_flex().gap(SPACE.half).items_center().children(dots(2)).child(middle).children(dots(2));
}

// The field guide: what everything on the map means, and how to drive it.
export class Guide {
  constructor(_cx, props) {
    this.overlay = props.overlay;
  }

  render() {
    const t = theme();
    const c = colors(t);
    const controls = [
      ["Click a ship", "select it and ask TAD-OHW for a report"],
      ["Double-click a ship", "go to its tab"],
      ["Right-click a ship", "go, report, rename, interrupt or close"],
      ["Click a station", "switch to that sector"],
      ["Right-click a sector or station", "start a mission there with the agent you pick, collapse it, or close it"],
      ["Right-click a mission", "close it"],
      ["Right-click the map or list", "switch sectors, or start one in a folder you choose"],
      ["« and »", "fold or open the sector list and TAD-OHW"],
      ["Hover a ship", "see its agent's latest line"],
      ["Click L1LY", "go to the delivery that has waited longest"],
      ["Click a station's crates", "open Changes on that sector"],
      ["Drag a station or L1LY", "move it; right-click the map to reset the layout"],
      ["Drag a sector card", "move it up or down the list; the numerals follow"],
      ["Board", "open the mission board: every ship in one table, the ones that need you first"],
      ["Next (3) »", "on TAD-OHW's card: go to the next thing that needs you; All clear when nothing does"],
      ["Hide map", "give the terminal the whole height"],
      ["Missions today", "open the day's mission debrief"],
    ];
    return v_flex()
      .id("flotilla-guide")
      .size_full()
      .gap(SPACE.two)
      .p(SPACE.two)
      .font_family(PIXEL)
      .text_size(16)
      .bg(c.chrome)
      .child(h_flex().items_center()
        .child(div().flex_1().text_color(c.text).child("FIELD GUIDE"))
        .child(div().id("guide-close").px(SPACE.half).text_color(c.faint).hover((s) => s.text_color(c.interactive))
          .on_click(() => closeOverlay(this.overlay)).child("×")))
      .child(v_flex().id("guide-body").flex_1().min_h(0).gap(SPACE.two).overflow_y_scrollbar()
        .child(section(t, "SHIPS: ONE PER AGENT", [
          entry(t, sprite("ship-flight", 58, 22), "In flight", "The agent is working. Its lights glow cyan."),
          entry(t, sprite("ship-alert", 58, 22), "Red alert", "The agent needs your input. It shows HELP! and TAD-OHW sounds the klaxon."),
          entry(t, sprite("ship-delivered", 58, 22), "Delivered", "It finished while you weren't looking and parks at L1LY."),
          entry(t, sprite("ship-docked", 58, 22), "Docked", "Idle, waiting beside its sector's station."),
          entry(t, sprite("escort-working", 20, 12), "Escort probes", "Helper terminals an agent started (dev servers, test runs, agents in their own tab) orbit its ship."),
          entry(t, sprite("escort-agent", 20, 12), "Sub-agent drones",
            "A helper an agent runs inside its own session, like Claude Code's background agents. Hover one to see what it's doing."),
          entry(t, h_flex().gap(SPACE.half).child(sprite("ship-lance-docked", 29, 11)).child(sprite("ship-skiff-docked", 29, 11)), "Ship classes",
            "Claude Code flies a Dart, Codex a Lance and other agents a Skiff. Hover a ship for its callsign and a few words on what it's doing. On a crowded map, ships show their callsign, or only their hull, to make room."),
          entry(t, h_flex().gap(3).children(["#5ff2e8", "#5ff2e8", null, null].map((fill) => fill ? div().size(6).bg(fill) : div().size(6).border(1).border_color(c.faint))), "Mission pips",
            "How far the ship's pull request has come: draft, in review, approved, mergeable. Red means something holds it up (conflicts, changes requested, failing checks), with a pulsing pip where it's stuck. All green with the last one pulsing means it's queued to merge. Violet means merged. TAD-OHW announces each step, and new comments. No pips: its branch has no PR."),
          entry(t, div().w(16).h(3).bg(c.frame).child(div().w(3).h(3).bg(c.status.working)), "Fuel gauge",
            "A small bar to the right of the pips when the agent has under half its context left before it auto-compacts. Amber under 25%, red and pulsing under 10%. Hover the ship for the exact number. TAD-OHW mentions it once under 10%."),
          entry(t, div().relative().w(72).h(36).child(sprite("ship-flight", 58, 22).absolute().left(7).top(7)).child(sprite("shield-0", 72, 36).absolute().left(0).top(0)), "Shield",
            "A honeycomb shield around a working ship while its agent runs a command in the shell, like a test run or a build. A bright band sweeps across it now and then. Hover the ship to see the command. It drops when the command finishes."),
          entry(t, h_flex().items_start().child(sprite("ship-flight", 58, 22)).child(div().size(5).bg(c.status.working).opacity(0.7).ml(-8).mt(1)), "Stall light",
            "A dim amber light at a working ship's nose when its screen hasn't changed for 10 minutes, apart from timers and token counts. It may be stuck, or in a long quiet step. It goes out as soon as the screen changes. TAD-OHW mentions it once."),
        ]))
        .child(section(t, "THE MAP", [
          entry(t, sprite("station-working", 57, 45), "Stations are sectors", "Each Herdr space is a sector. Its tabs are missions. The antenna light shows its latest chat's status, in the same colors as TAD-OHW's mic, and pulses red when that chat needs you. Drag a station to move it."),
          entry(t, h_flex().items_center().gap(2).child(sprite("ship-mini-docked", 24, 12)).child(sprite("station-mini-idle", 33, 30)), "Collapsed sectors",
            "A sector you're not in whose ships have all been docked for 5 minutes, with nothing on it moving, shrinks to a small station along the bottom of the map with its ships in a close orbit, so the busy sectors get the room. It opens as soon as anything happens there, and TAD-OHW says so. Hover it for its ships, cargo and PR. Its card in the sector list collapses too. Click ▼ or ► beside a card's name, or right-click a sector, to collapse or expand it yourself, even the one you're in."),
          entry(t, sprite("hall", 98, 42), "L1LY", "Deliveries wait here until you review them. Click it to go to the one that has waited longest. Drag it to move it."),
          entry(t, sprite("courier", 20, 12), "Review requests",
            "A courier docks beside L1LY for each open pull request where someone asked for your review. Click one to open it on GitHub. It turns amber after a day of waiting and red after two. A bright dot above one means new commits since your review."),
          entry(t, v_flex().gap(SPACE.half).items_center().child(beaconSample(t, "failed")).child(beaconSample(t, "ready")),
            "Pull request beacons", "Above a station: in review, checks running, CI failed, conflicts, changes requested, ready or queued to merge. The ones that need you pulse. TAD-OHW logs each change and every new comment or review, and who it's from, and chimes when it merges. Click a failed one to see which checks failed, or any other to open the PR."),
          entry(t, v_flex().gap(1).child(sprite("crate", 18, 14)).child(sprite("crate", 18, 14)), "Cargo",
            "Crates beside a station are its folder's uncommitted changes, one per five files. Click them to see the diff. Commit and TAD-OHW logs the cargo as secured. A tag under a station's name means its branch needs a rebase: CONFLICTS when merging the default branch would conflict, or BEHIND when it trails by 10 or more commits as of your last fetch."),
          entry(t, linkSample(c.quiet, div().px(SPACE.half).bg(c.plate).text_color(c.quiet).child("#4331")), "Formations",
            "Ships working on the same ticket are joined by a faint dotted line, with the ticket number beside the first. The number comes from each ship's branch, else its tab name. Hover the number to see who's in it."),
          entry(t, linkSample(c.status.blocked, div().px(SPACE.half).bg(c.plate).text_color(c.status.blocked).child("⚠ 2 files")), "Collision course",
            "A red dotted line joins two agents with uncommitted changes to the same files, in two checkouts of one repo, like a main checkout and its worktree. Hover the tag for the files. TAD-OHW logs when it starts and ends. Agents sharing one folder can't be told apart, so they're never flagged."),
          entry(t, linkSample(c.faint, div().size(4).flex_none().bg(c.text)), "Comms",
            "When one agent messages another with hc send, a bright dot flies from sender to receiver, then a faint line stays for about 20 seconds. Hover it to read the message. TAD-OHW logs each one."),
          entry(t, div().px(SPACE.half).bg(c.plate).border(1).border_color(c.status.blocked).text_color(c.status.blocked).child("⚠ main is red"), "Red main branch",
            "A banner across the top of the map when CI fails on a repo's default branch, with the workflows that failed. Click it to open the failed run. TAD-OHW logs when it turns red and when it's green again. Click × to dismiss it until another run fails."),
        ]))
        .child(section(t, "THE TOP BAR", [
          entry(t, div().text_color(c.status.working).child("▶ 3 in flight"), "Fleet counts",
            "How many ships are in flight, on red alert, delivered and docked. The window title and Dock badge show the same."),
          entry(t, div().text_color(c.quiet).child("★ 12 missions"), "Mission tally",
            "Missions finished today and your streak of days with one. Click it for the mission debrief: deliveries, alerts, time in flight and the busiest sector."),
          entry(t, div().text_color(c.quiet).child("✉ 3 to review"), "Review requests",
            "Pull requests waiting on your review. Click it to see them all on GitHub. Hidden when there are none."),
          entry(t, div().text_color(c.quiet).child("@ 4 inbox"), "GitHub inbox",
            "Unread GitHub notifications, apart from review requests. Click it to open them on GitHub. TAD-OHW logs new mentions, assignments and issue comments. Hidden when there are none."),
        ]))
        .child(section(t, "TAD-OHW", [
          entry(t, sprite("tad-calm", 51, 69), "Your ship's computer",
            "He logs fleet news, speaks alerts and deliveries, briefs you on what happened while you were away, and lets you answer a ship on red alert right from his panel. He blinks and glances around while he waits, and dozes off after ten quiet minutes until the next news. Click his portrait for the selected ship's latest messages and flight log."),
        ]))
        .child(section(t, "CONTROLS", controls.map(([what, does]) =>
          h_flex().gap(SPACE.two)
            .child(div().w(200).flex_none().text_color(c.text).child(what))
            .child(div().flex_1().text_color(c.quiet).child(does))))))
      .child(h_flex().gap(SPACE.one)
        .child(button(t, "guide-tour", "Take the tour", () => {
          closeOverlay(this.overlay);
          openTour();
        }))
        .child(button(t, "guide-settings", "Settings", () => {
          closeOverlay(this.overlay);
          run("app.settings");
        }))
        .child(button(t, "guide-done", "Close", () => closeOverlay(this.overlay))));
  }
}

const STEPS = [
  {
    title: "Welcome to the Flotilla",
    art: [["tad-happy", 51, 69], ["ship-flight", 58, 22]],
    text: "Every coding agent you run is a probe ship on this star map. TAD-OHW, the frog who runs the radio aboard L1LY, keeps you posted.",
  },
  {
    title: "Sectors and missions",
    art: [["station-working", 57, 45], ["station-blocked", 57, 45]],
    text: "Each Herdr space is a sector with its own station, listed on the left. Its tabs are missions. Drag a card in the list to reorder them. A station's antenna light shows its latest chat: amber working, red needs you, green delivered. Drag a station anywhere on the map. A quiet sector collapses to a small station at the bottom, its docked ships in orbit, and opens again when something happens there.",
  },
  {
    title: "Reading a ship",
    art: [["ship-flight", 58, 22], ["ship-alert", 58, 22], ["ship-delivered", 58, 22], ["ship-docked", 58, 22]],
    text: "In flight means working. Red alert means it needs you. Delivered means it finished while you were away. Docked means idle. The pips under a ship show how far its pull request has come; a small bar beside them means it is running low on context, and an amber light at its nose means its screen hasn't changed in 10 minutes. Hover a ship for a few words on what it's doing.",
  },
  {
    title: "L1LY",
    art: [["hall", 147, 63]],
    text: "Finished work parks here. Click L1LY to go to the delivery that has waited longest; click again for the next. Drag it if you want it somewhere else. Couriers beside it are pull requests waiting on your review. They turn amber after a day and red after two.",
  },
  {
    title: "TAD-OHW",
    art: [["tad-alert", 51, 69], ["tad-calm", 51, 69]],
    text: "He sits beside your terminal and logs what changes. When a ship needs you he opens its question with answer buttons, so you can reply without leaving your tab. Click his portrait for a report on the selected ship.",
  },
  {
    title: "Getting around",
    art: [["ship-docked", 58, 22]],
    text: "Click a ship to select it. Double-click to go to its tab. Right-click a ship, a station or the map for more: rename, start a mission, or start a sector in a folder you choose. Board lists every ship; TAD-OHW's Next goes to what needs you.",
  },
  {
    title: "Beacons, cargo and helpers",
    art: [["crate", 18, 14], ["escort-working", 20, 12], ["escort-agent", 20, 12]],
    text: "A beacon over a station shows its pull request. Crates are uncommitted changes; click them to see the diff. Escorts and violet drones around a ship are its helpers. A red banner across the top means CI failed on a main branch. Dotted lines join ships on one ticket; a red one means two agents changed the same files.",
  },
  {
    title: "Make it yours",
    art: [["tad-happy", 51, 69]],
    text: "Click the mission tally in the top bar for today's debrief. In Settings > Look, turn on Demo fleet, give TAD-OHW a voice, or pick when he speaks. The ? opens the field guide any time.",
  },
];

// A first-time walk through the layout, one step at a time.
export class Tour {
  constructor(_cx, props) {
    this.overlay = props.overlay;
    this.step = 0;
  }

  finish() {
    setShared(TOUR_DONE, true);
    closeOverlay(this.overlay);
  }

  render() {
    const t = theme();
    const c = colors(t);
    const step = STEPS[this.step];
    const last = this.step === STEPS.length - 1;
    const go = (to) => (_e, cx) => {
      this.step = to;
      cx.notify();
    };
    return v_flex()
      .id("flotilla-tour")
      .size_full()
      .gap(SPACE.two)
      .p(SPACE.two)
      .font_family(PIXEL)
      .text_size(16)
      .bg(c.chrome)
      .child(h_flex().items_center()
        .child(div().flex_1().text_color(c.faint).child(`${this.step + 1} / ${STEPS.length}`))
        .child(div().id("tour-skip").text_color(c.faint).hover((s) => s.text_color(c.interactive))
          .on_click(() => this.finish()).child("Skip")))
      .child(framed(t, h_flex().h(120).gap(SPACE.two).items_center().justify_center().bg(c.space)
        .children(step.art.map(([name, w, h]) => sprite(name, w, h)))))
      .child(div().text_color(c.text).child(step.title))
      .child(div().flex_1().text_color(c.quiet).child(step.text))
      .child(h_flex().gap(SPACE.half).justify_center().children(STEPS.map((_, i) =>
        div().size(SPACE.one).bg(i === this.step ? c.interactive : c.frame))))
      .child(h_flex().gap(SPACE.one)
        .when(this.step > 0, (el) => el.child(button(t, "tour-back", "Back", go(this.step - 1))))
        .when(last, (el) => el.child(button(t, "tour-settings", "Open Settings", () => {
          this.finish();
          run("app.settings");
        })))
        .child(button(t, "tour-next", last ? "Finish" : "Next", last ? () => this.finish() : go(this.step + 1))));
  }
}
