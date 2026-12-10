import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, run, settings } from "herdr";
import { missionName, fleetNow, sectorsNow, command, roman } from "./fleet.js";
import { PIXEL, SPACE, colors, statusColor } from "./tokens.js";
import { framed, button } from "./ui.js";
import { openSectorMenu, openMissionMenu, canToggle, isCollapsed, toggleCollapse } from "./sector-menu.js";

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

// A press has to move this far before it's a drag rather than a click.
const DRAG_START_PX = 4;

function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

// A sector card: its name, one count line, and a row per mission with a dot
// in that mission's status color. Status details live on the HUD and the map.
// A sector collapsed on the map is collapsed here too, down to its name and
// count line; the ▼ or ► beside its name collapses or expands it in both.
// Drag a card to move the sector; `drag` is the list's dragging (see
// Sectors). While one is dragged it dims, and a line shows where it lands.
function sector(s, i, t, fleet, drag) {
  const c = colors(t);
  const crew = fleet.filter((a) => a.space === s.id);
  const shut = isCollapsed(s.id);
  const moving = drag.moving();
  const from = moving?.index;
  const line = (edge) => div().absolute().left(0).right(0)[edge](-SPACE.half - 1).h(2).bg(c.interactive);
  const card = framed(t, v_flex()
    .id(`sector-card-${s.id}`)
    .on_mouse_down("right", (_e, cx) => openSectorMenu(cx, s))
    .on_mouse_down("left", (e) => drag.start(s, i, e))
    .on_mouse_move((_e, cx) => drag.over(s, i, cx))
    .gap(SPACE.half)
    .p(SPACE.one)
    .child(h_flex().gap(SPACE.one).items_center()
      .child(div().id(`sector-${s.id}`).flex_1().min_w(0).truncate().text_color(s.active ? c.interactive : c.text)
        .hover((el) => el.text_color(c.interactive))
        .on_click(() => {
          if (!drag.wasDrag()) command("space.select", { id: s.id });
        })
        .child(`${roman(i + 1)} · ${s.name}`))
      .when(canToggle(s), (el) => el.child(toggleButton(t, `sector-collapse-${s.id}`, shut ? "►" : "▼",
        shut ? "Expand this sector here and on the map" : "Collapse this sector here and on the map", () => {
          if (!drag.wasDrag()) toggleCollapse(s.id);
        }))))
    .child(div().text_color(c.faint).child(`${plural(s.tabs.length, "mission")} · ${plural(crew.length, "ship")}`))
    .children(shut ? [] : s.tabs.map((tab) => {
      const ships = crew.filter((a) => a.tab === tab.id).length;
      const shown = s.active && tab.active;
      const name = missionName(tab, fleet);
      return h_flex()
        .id(`mission-${tab.id}`)
        .gap(SPACE.one)
        .px(SPACE.half)
        .items_center()
        .bg(shown ? t.selected : c.panel)
        .hover((el) => el.bg(t.hover))
        .on_click(() => {
          if (drag.wasDrag()) return;
          command("space.select", { id: s.id });
          command("tab.select", { id: tab.id });
        })
        .on_mouse_down("right", (_e, cx) => openMissionMenu(cx, tab, name))
        .child(div().size(SPACE.one).flex_none().bg(tab.status ? statusColor(t, tab.status) : c.frame))
        .child(div().flex_1().min_w(0).truncate().text_color(shown ? c.text : c.quiet).child(name))
        .when(ships > 1, (el) => el.child(div().text_color(c.faint).child(`×${ships}`)));
    })), { selected: s.active });
  return div().relative().flex_none()
    .when(from === i, (el) => el.opacity(0.5))
    .child(card)
    .when(Boolean(moving) && moving.to === i && i < from, (el) => el.child(line("top")))
    .when(Boolean(moving) && moving.to === i && i > from, (el) => el.child(line("bottom")));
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

// Sectors move within their machine's block, as Herdr orders them: local
// spaces first, then each other machine's. A sector's numeral is its place in
// the list, so moving one renumbers the sectors between.
export class Sectors {
  constructor() {
    this.width = 268;
    // Dragging a card: { id, machine, index, from, moved, to }.
    this.drag = null;
    this.dragEndedAt = 0;
    this.dragApi = {
      start: (s, i, event) => {
        this.drag = { id: s.id, machine: s.machine ?? null, index: i, from: event.position, moved: false, to: i };
      },
      over: (s, i, cx) => {
        const d = this.drag;
        if (!d?.moved || d.to === i || (s.machine ?? null) !== d.machine) return;
        d.to = i;
        cx.notify();
      },
      moving: () => (this.drag?.moved ? this.drag : null),
      // A click right after a drag ended belongs to the drag.
      wasDrag: () => Boolean(this.drag?.moved) || Date.now() - this.dragEndedAt < 300,
    };
  }

  moveDrag(event, cx) {
    const d = this.drag;
    if (!d) return;
    if (event.pressed_button !== "left") {
      this.endDrag(cx);
      return;
    }
    if (d.moved) return;
    const zoom = settings().zoom ?? 1;
    if (Math.hypot(event.position.x - d.from.x, event.position.y - d.from.y) / zoom < DRAG_START_PX) return;
    d.moved = true;
    cx.notify();
  }

  // Drops it: `space.move` takes the place it ends up at, counting from 1.
  endDrag(cx) {
    const d = this.drag;
    this.drag = null;
    if (!d?.moved) return;
    this.dragEndedAt = Date.now();
    if (d.to !== d.index) command("space.move", { id: d.id, index: d.to + 1 });
    cx.notify();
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
      .on_window_mouse_move((e, cx) => this.moveDrag(e, cx))
      .on_window_mouse_up("left", (_e, cx) => this.endDrag(cx))
      .when(Boolean(this.drag?.moved), (el) => el.cursor_grabbing())
      .child(narrow
        ? toggleButton(t, "sidebar-open", "»", "Open the sector list", unfold)
        : h_flex().gap(SPACE.one).items_center()
          .child(div().flex_1().text_color(c.heading).child("SECTORS"))
          .child(div().text_color(c.faint).child(`${sectors.length}`))
          .child(toggleButton(t, "sidebar-fold", "«", "Fold the sector list", () => fold(this.width))))
      .child(
        v_flex().id("sector-list").flex_1().min_h(0).gap(SPACE.one).overflow_y_scrollbar()
          .children(narrow ? rail(t, sectors) : sectors.map((s, i) => sector(s, i, t, fleet, this.dragApi))))
      .when(!narrow, (el) => el.child(
        h_flex().gap(SPACE.one)
          .child(button(t, "new-mission", "+ Mission", () => run("tab.new")))
          .child(button(t, "new-sector", "+ Sector", () => run("space.new")))));
  }
}
