import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, run, settings } from "herdr";
import { missionName, fleetNow, sectorsNow, command, roman } from "./fleet.js";
import { PIXEL, SPACE, colors, statusColor } from "./tokens.js";
import { framed, button } from "./ui.js";
import { openSectorMenu } from "./sector-menu.js";

// The sidebar folds to a rail of numerals and opens back to the width it had.
const RAIL_W = 56;
const OPEN_W = 268;
const WIDTH_KEY = "flotilla.sidebar-width";

function fold(width) {
  localStorage.setItem(WIDTH_KEY, String(Math.round(width)));
  run("layout.resize", { id: "sidebar", px: RAIL_W });
}

function unfold() {
  run("layout.resize", { id: "sidebar", px: Number(localStorage.getItem(WIDTH_KEY)) || OPEN_W });
}

function toggleButton(t, id, glyph, tooltip, action) {
  const c = colors(t);
  return div().id(id).px(SPACE.half).text_center().text_color(c.faint)
    .hover((s) => s.text_color(c.interactive))
    .tooltip(tooltip)
    .on_click(action)
    .child(glyph);
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

// A sector card: its name, one count line, and a row per mission with a dot
// in that mission's status color. Status details live on the HUD and the map.
function sector(s, i, t, fleet) {
  const c = colors(t);
  const crew = fleet.filter((a) => a.space === s.id);
  return framed(t, v_flex()
    .id(`sector-card-${s.id}`)
    .on_mouse_down("right", (_e, cx) => openSectorMenu(cx, s))
    .gap(SPACE.half)
    .p(SPACE.one)
    .child(
      div().id(`sector-${s.id}`).truncate().text_color(s.active ? c.interactive : c.text)
        .hover((el) => el.text_color(c.interactive))
        .on_click(() => command("space.select", { id: s.id }))
        .child(`${roman(i + 1)} · ${s.name}`))
    .child(div().text_color(c.faint).child(`${plural(s.tabs.length, "mission")} · ${plural(crew.length, "ship")}`))
    .children(s.tabs.map((tab) => {
      const ships = crew.filter((a) => a.tab === tab.id).length;
      const shown = s.active && tab.active;
      return h_flex()
        .id(`mission-${tab.id}`)
        .gap(SPACE.one)
        .px(SPACE.half)
        .items_center()
        .bg(shown ? t.selected : c.panel)
        .hover((el) => el.bg(t.hover))
        .on_click(() => {
          command("space.select", { id: s.id });
          command("tab.select", { id: tab.id });
        })
        .child(div().size(SPACE.one).flex_none().bg(tab.status ? statusColor(t, tab.status) : c.frame))
        .child(div().flex_1().min_w(0).truncate().text_color(shown ? c.text : c.quiet).child(missionName(tab, fleet)))
        .when(ships > 1, (el) => el.child(div().text_color(c.faint).child(`×${ships}`)));
    })), { selected: s.active });
}

// A folded sidebar is too narrow for cards: one numeral per sector, colored by status.
function rail(t, sectors) {
  const c = colors(t);
  return sectors.map((s, i) =>
    div()
      .id(`rail-${s.id}`)
      .py(SPACE.half)
      .text_center()
      .text_color(s.status ? statusColor(t, s.status) : s.active ? c.interactive : c.quiet)
      .bg(s.active ? t.selected : c.chrome)
      .on_click(() => command("space.select", { id: s.id }))
      .on_mouse_down("right", (_e, cx) => openSectorMenu(cx, s))
      .child(roman(i + 1)));
}

export class Sectors {
  constructor() {
    this.width = 268;
  }

  render() {
    const t = theme();
    const c = colors(t);
    const fleet = fleetNow();
    const sectors = sectorsNow();
    const narrow = this.width < 160;

    return v_flex()
      .id("flotilla-sectors")
      .size_full()
      .gap(SPACE.one)
      .p(SPACE.one)
      .font_family(PIXEL)
      .text_size(16)
      .bg(c.chrome)
      .on_size_change((size, cx) => {
        this.width = size.width / (settings().zoom ?? 1);
        cx.notify();
      })
      .on_mouse_down("right", (_e, cx) => openSectorMenu(cx))
      .child(narrow
        ? toggleButton(t, "sidebar-open", "»", "Open the sector list", unfold)
        : h_flex().gap(SPACE.one).items_center()
          .child(div().flex_1().text_color(c.heading).child("SECTORS"))
          .child(div().text_color(c.faint).child(`${sectors.length}`))
          .child(toggleButton(t, "sidebar-fold", "«", "Fold the sector list", () => fold(this.width))))
      .child(
        v_flex().id("sector-list").flex_1().min_h(0).gap(SPACE.one).overflow_y_scrollbar()
          .children(narrow ? rail(t, sectors) : sectors.map((s, i) => sector(s, i, t, fleet))))
      .when(!narrow, (el) => el.child(
        h_flex().gap(SPACE.one)
          .child(button(t, "new-mission", "+ Mission", () => run("tab.new")))
          .child(button(t, "new-sector", "+ Sector", () => run("space.new")))));
  }
}
