import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, run, layout, layoutOptions, shared, setWindowTitle, setBadge, checking, pickFolder } from "herdr";
import { TOUR_DONE, openGuide, openTour } from "./guide.js";
import { NEW_SECTOR_KEY, clock, command, dayKey, fleetNow, sectorsNow, reviewsNow, inboxNow, openUrl, demoOn, visible } from "./fleet.js";
import { openDebrief } from "./debrief.js";
import { openBoard } from "./board.js";
import { NOTIFICATIONS_URL } from "./inbox.js";
import { PIXEL, SPACE, colors, statusColor } from "./tokens.js";

const CHIPS = [
  ["working", "►", "in flight"],
  ["blocked", "!", "red alert"],
  ["done", "☼", "delivered"],
  ["idle", "╞", "docked"],
];
const TALLY_KEY = "flotilla.tally";
const REVIEW_REQUESTS_URL = "https://github.com/pulls/review-requested";
const DAY_MS = 86400000;

function findNode(node, id) {
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

// Missions completed today and the run of days with at least one, kept in
// this mod's localStorage file so they survive restarts.
function loadTally() {
  return JSON.parse(localStorage.getItem(TALLY_KEY) ?? "null") ?? { day: null, count: 0, streak: 0 };
}

function recordMission(tally, now) {
  const today = dayKey(now);
  if (tally.day === today) return { ...tally, count: tally.count + 1 };
  const continues = tally.day === dayKey(now - DAY_MS);
  return { day: today, count: 1, streak: continues ? tally.streak + 1 : 1 };
}

// What the tally shows right now: a day with no missions yet shows 0, and a
// streak ends once a whole day passes without one.
function shownTally(tally, now) {
  const today = dayKey(now);
  const count = tally.day === today ? tally.count : 0;
  const streak = tally.day === today || tally.day === dayKey(now - DAY_MS) ? tally.streak : 0;
  return { count, streak };
}

function windowTitle(fleet) {
  const parts = [
    [fleet.filter((a) => a.status === "working").length, "in flight"],
    [fleet.filter((a) => a.status === "blocked").length, "alert"],
    [fleet.filter((a) => a.status === "done").length, "delivered"],
  ].filter(([n]) => n > 0).map(([n, word]) => `${n} ${word}`);
  return ["Flotilla", ...(parts.length ? parts : ["all docked"])].join(" · ");
}

export class Hud {
  constructor(cx) {
    this.statuses = new Map(fleetNow().map((a) => [a.address, a.status]));
    this.tally = loadTally();
    this.title = null;
    this.badge = null;
    // The first time the layout shows, the tour opens by itself.
    this.tourChecked = false;
    cx.timer.every(1500, () => {
      if (this.tourChecked || checking() || !visible()) return;
      this.tourChecked = true;
      if (shared(TOUR_DONE) !== true) openTour();
    });
    // New sector requests from the sector menu: the HUD opens the folder
    // picker and starts the sector in the folder you choose.
    this.sectorAsked = shared(NEW_SECTOR_KEY)?.at ?? 0;
    cx.timer.every(250, (cx) => {
      const request = shared(NEW_SECTOR_KEY);
      if (!request || request.at === this.sectorAsked) return;
      this.sectorAsked = request.at;
      cx.spawn(async () => {
        const folder = await pickFolder({ prompt: "Choose the new sector's folder" }).catch(() => null);
        if (folder) command("space.new", { folder });
      });
    });
    // The clock only changes once a minute, and only matters on screen.
    cx.timer.every(30000, (cx) => {
      if (visible()) cx.notify();
    });
  }

  // A mission is complete when a working agent finishes: it turns done (you
  // weren't looking) or idle (you were). A new agent first seen already done
  // finished its mission before it ever reported working.
  trackMissions(fleet) {
    // Right after the demo fleet there is nothing to compare with yet.
    if (this.statuses === null) {
      this.statuses = new Map(fleet.map((a) => [a.address, a.status]));
      return;
    }
    const now = Date.now();
    let completed = false;
    for (const a of fleet) {
      const before = this.statuses.get(a.address);
      if ((before === "working" && (a.status === "done" || a.status === "idle")) || (before === undefined && a.status === "done")) {
        this.tally = recordMission(this.tally, now);
        completed = true;
      }
    }
    this.statuses = new Map(fleet.map((a) => [a.address, a.status]));
    if (completed && !checking()) localStorage.setItem(TALLY_KEY, JSON.stringify(this.tally));
  }

  // The window title and Dock badge are only set when they change.
  updateWindow(fleet) {
    if (checking()) return;
    const title = windowTitle(fleet);
    if (title !== this.title) {
      this.title = title;
      setWindowTitle(title);
    }
    const blocked = fleet.filter((a) => a.status === "blocked").length;
    const badge = blocked ? String(blocked) : null;
    if (badge !== this.badge) {
      this.badge = badge;
      setBadge(badge);
    }
  }

  close() {
    setWindowTitle(null);
    setBadge(null);
  }

  render() {
    const t = theme();
    const c = colors(t);
    const fleet = fleetNow();
    // The demo fleet never counts as missions or reaches the window title and
    // Dock badge. Forgetting what it saw keeps it out of the tally later.
    if (demoOn()) {
      this.statuses = null;
    } else {
      this.trackMissions(fleet);
      this.updateWindow(fleet);
    }
    const { count, streak } = shownTally(this.tally, Date.now());
    const reviews = reviewsNow().length;
    const inbox = inboxNow().length;
    const alert = fleet.some((a) => a.status === "blocked");
    const active = sectorsNow().find((s) => s.active);
    // layout() is null without a window (during `herdr-app check`).
    const tree = layout();
    const mapHidden = Boolean(tree && findNode(tree, "scene")?.hidden);
    // The HUD drags the window, so its own controls keep their presses.
    const keepPress = (_e, cx) => cx.stop_propagation();

    return h_flex()
      .id("flotilla-hud")
      .size_full()
      .items_center()
      .gap(SPACE.two)
      // Room for the macOS window buttons, which sit over the HUD.
      .pl(84)
      .pr(SPACE.two)
      .font_family(PIXEL)
      .text_size(16)
      .bg(c.chrome)
      .border_b(1)
      .border_color(alert ? c.status.blocked : c.frame)
      // The status line gives way when the window is narrow; the buttons
      // and the clock always show.
      .child(h_flex().flex_1().min_w(0).overflow_hidden().items_center().gap(SPACE.two)
        .child(div().flex_none().text_color(c.text).child("◄ FLOTILLA COMMAND ►"))
        .children(CHIPS.map(([status, glyph, word]) => {
          const n = fleet.filter((a) => a.status === status).length;
          return div().text_color(n ? statusColor(t, status) : c.faint).child(`${glyph} ${n} ${word}`);
        }))
        .when(layoutOptions().tally !== false, (el) => el.child(div().id("hud-tally").text_color(count ? c.quiet : c.faint)
          .hover((s) => s.text_color(c.interactive))
          .tooltip("Today's mission debrief")
          .on_mouse_down("left", keepPress)
          .on_click(() => openDebrief())
          .child(`★ ${count} ${count === 1 ? "mission" : "missions"} today${streak > 1 ? ` · ${streak}-day streak` : ""}`)))
        .when(reviews > 0, (el) => el.child(div().id("hud-reviews").text_color(c.quiet)
          .hover((s) => s.text_color(c.interactive))
          .tooltip("Pull requests waiting on your review · click to open them on GitHub")
          .on_mouse_down("left", keepPress)
          .on_click(() => openUrl(REVIEW_REQUESTS_URL))
          .child(`✉ ${reviews} to review`)))
        .when(inbox > 0, (el) => el.child(div().id("hud-inbox").text_color(c.quiet)
          .hover((s) => s.text_color(c.interactive))
          .tooltip("Unread GitHub notifications, apart from review requests · click to open them on GitHub")
          .on_mouse_down("left", keepPress)
          .on_click(() => openUrl(NOTIFICATIONS_URL))
          .child(`@ ${inbox} inbox`)))
        .child(div().flex_1())
        .when(Boolean(active), (el) => el.child(div().max_w(220).truncate().text_color(c.quiet).child(`Sector: ${active.name}`))))
      .child(
        div().id("hud-board").px(SPACE.one).border(1).border_color(c.bevel).text_color(c.text)
          .hover((s) => s.bg(t.hover).border_color(c.interactive))
          .tooltip("Mission board: every ship in one table, what needs you first")
          .on_mouse_down("left", keepPress)
          .on_click(() => openBoard())
          .child("Board"))
      .child(
        div().id("hud-map").px(SPACE.one).border(1).border_color(c.bevel).text_color(c.text)
          .hover((s) => s.bg(t.hover).border_color(c.interactive))
          .on_mouse_down("left", keepPress)
          .on_click(() => run("layout.toggle", { id: "scene" }))
          .child(mapHidden ? "Show map" : "Hide map"))
      .child(
        div().id("hud-help").px(SPACE.one).border(1).border_color(c.bevel).text_color(c.text)
          .hover((s) => s.bg(t.hover).border_color(c.interactive))
          .tooltip("Field guide")
          .on_mouse_down("left", keepPress)
          .on_click(() => openGuide())
          .child("?"))
      .child(div().text_color(c.quiet).child(clock(Date.now())));
  }
}
