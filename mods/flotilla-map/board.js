import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, setShared, openOverlay, closeOverlay } from "herdr";
import { PR_STAGE_SHORT, PR_TROUBLE_SHORT } from "./prwords.js";
import { SELECTED, WORDS, callsign, label, missionName, elapsed, fleetNow, sectorsNow, prsNow, beaconsNow, reviewsNow, screensNow, command, openUrl } from "./fleet.js";
import { attentionQueue } from "./attention.js";
import { PIXEL, SPACE, colors } from "./tokens.js";
import { framed } from "./ui.js";

// Per-ship health read off each agent's screen: context left as a percent and
// how long it has looked stalled, by ship address. Either may be null.

// Context below this percent shows in red.
const LOW_CONTEXT = 20;
const COLUMNS = [
  ["SHIP", 210],
  ["STATUS", 88],
  ["TIME", 72],
  ["PR", 136],
  ["CTX", 48],
  ["STALL", 56],
  ["TAB", null],
];

export function openBoard() {
  openOverlay({ mod: "flotilla-map", props: { role: "board" }, kind: "dialog", width: 820, height: 520 });
}

function cell(width, el) {
  return width ? el.w(width).flex_none().truncate() : el.flex_1().min_w(0).truncate();
}

function prCell(c, pr) {
  if (!pr) return div();
  const word = pr.merged ? "merged" : pr.trouble ? PR_TROUBLE_SHORT[pr.trouble] : pr.queued ? "queued" : PR_STAGE_SHORT[pr.step];
  return h_flex().gap(SPACE.half)
    .child(div().text_color(c.text).child(`#${pr.number}`))
    .child(div().text_color(pr.trouble ? c.status.blocked : c.quiet).child(word));
}

// Every ship in one table, grouped by sector. Within a sector the ships that
// need you come first, in the attention queue's order, so one glance down the
// table finds them without a second view to switch to.
export class Board {
  constructor(_cx, props) {
    this.overlay = props.overlay;
  }

  close() {
    closeOverlay(this.overlay);
  }

  row(t, a, { fleet, prs, screens, tabs, needsYou, now }) {
    const c = colors(t);
    const pr = prs[a.address];
    const health = screens[a.address] ?? {};
    const tab = tabs.find((x) => x.id === a.tab);
    const stalled = health.stalledFor != null ? `${Math.max(1, Math.round(health.stalledFor / 60000))}m` : "";
    const values = [
      div().child(h_flex().gap(SPACE.half)
        .child(div().flex_none().text_color(c.faint).child(callsign(a)))
        .child(div().min_w(0).truncate().text_color(c.text).child(label(a)))),
      div().text_color(c.status[a.status]).child(WORDS[a.status]),
      div().text_color(c.faint).child(elapsed(a.since, now)),
      prCell(c, pr),
      div().text_color(health.context != null && health.context < LOW_CONTEXT ? c.status.blocked : c.quiet)
        .child(health.context != null ? `${Math.round(health.context)}%` : ""),
      div().text_color(c.status.blocked).child(stalled),
      div().text_color(c.quiet).child(tab ? missionName(tab, fleet) : a.tab_name),
    ];
    return h_flex()
      .id(`board-row-${a.address}`)
      .gap(SPACE.one)
      .px(SPACE.one)
      .py(SPACE.half)
      .items_center()
      // A bar down the left edge marks the ships that need you.
      .border_l(2)
      .border_color(!needsYou ? c.panel : a.status === "done" ? c.status.done : c.status.blocked)
      .hover((s) => s.bg(t.hover))
      .tooltip(`Go to ${label(a)}`)
      .on_click(() => {
        command("agent.focus", { terminal: a.address });
        setShared(SELECTED, a.address);
        this.close();
      })
      .children(values.map((el, i) => {
        const shaped = cell(COLUMNS[i][1], el);
        if (i !== 3 || !pr?.url) return shaped;
        return shaped.id(`board-pr-${a.address}`)
          .hover((s) => s.bg(c.bevel))
          .tooltip("Open the pull request")
          .on_click((_e, cx) => {
            cx.stop_propagation();
            openUrl(pr.url);
          });
      }));
  }

  render() {
    const t = theme();
    const c = colors(t);
    const now = Date.now();
    const fleet = fleetNow();
    const prs = prsNow();
    const beacons = beaconsNow();
    const reviews = reviewsNow();
    const screens = screensNow();
    const sectors = sectorsNow();
    const tabs = sectors.flatMap((s) => s.tabs);
    const queue = attentionQueue({ fleet, prs, beacons, reviews, name: label });
    const rank = new Map();
    queue.forEach((item, i) => {
      if (item.go.terminal && !rank.has(item.go.terminal)) rank.set(item.go.terminal, i);
    });
    const byRank = (a, b) => (rank.get(a.address) ?? Infinity) - (rank.get(b.address) ?? Infinity) || (a.tab_index ?? 0) - (b.tab_index ?? 0);
    const known = new Set(sectors.map((s) => s.id));
    const groups = [
      ...sectors.map((s) => [s.name, fleet.filter((a) => a.space === s.id)]),
      ["Other", fleet.filter((a) => !known.has(a.space))],
    ].filter(([, crew]) => crew.length).map(([name, crew]) => [name, [...crew].sort(byRank)]);
    const elsewhere = queue.filter((item) => item.go.url !== undefined);
    const data = { fleet, prs, screens, tabs, now };

    const header = h_flex().gap(SPACE.one).px(SPACE.one).text_color(c.faint)
      .children(COLUMNS.map(([name, width]) => cell(width, div().child(name))));

    return v_flex()
      .id("flotilla-board")
      .size_full()
      .gap(SPACE.two)
      .p(SPACE.two)
      .font_family(PIXEL)
      .text_size(16)
      .bg(c.chrome)
      .child(h_flex().items_center()
        .child(v_flex().flex_1()
          .child(div().text_color(c.text).child("MISSION BOARD"))
          .child(div().text_color(queue.length ? c.status.blocked : c.faint)
            .child(`${fleet.length} ${fleet.length === 1 ? "ship" : "ships"} · ${queue.length ? `${queue.length} need${queue.length === 1 ? "s" : ""} you` : "all clear"}`)))
        .child(div().id("board-close").px(SPACE.half).text_color(c.faint).hover((s) => s.text_color(c.interactive))
          .on_click(() => this.close()).child("×")))
      .child(v_flex().id("board-body").flex_1().min_h(0).gap(SPACE.two).overflow_y_scrollbar()
        .when(fleet.length === 0, (el) => el.child(div().text_color(c.quiet).child("No ships in the fleet.")))
        .when(fleet.length > 0, (el) => el.child(header))
        .children(groups.map(([name, crew]) => v_flex().gap(SPACE.half)
          .child(div().text_color(c.heading).child(name.toUpperCase()))
          .child(framed(t, v_flex().children(crew.map((a) =>
            this.row(t, a, { ...data, needsYou: rank.has(a.address) })))))))
        .when(elsewhere.length > 0, (el) => el
          .child(div().text_color(c.heading).child("WAITING ON YOU ELSEWHERE"))
          .child(framed(t, v_flex().children(elsewhere.map((item, i) => h_flex()
            .id(`board-elsewhere-${i}`)
            .gap(SPACE.one)
            .px(SPACE.one)
            .py(SPACE.half)
            .hover((s) => s.bg(t.hover))
            .on_click(() => openUrl(item.go.url))
            .child(div().w(SPACE.one).h(SPACE.one).flex_none().bg(item.kind === "beacon" ? c.status.blocked : c.quiet))
            .child(div().flex_1().min_w(0).truncate().text_color(c.text).child(item.title))
            .child(div().flex_none().text_color(item.kind === "beacon" ? c.status.blocked : c.faint).child(item.detail))))))));
  }
}
