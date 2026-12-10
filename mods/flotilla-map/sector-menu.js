import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, openOverlay, closeOverlay, shared, setShared, knownAgents } from "herdr";
import { NEW_SECTOR_KEY, PINS_KEY, command, sectorsNow, roman } from "./fleet.js";
import { PIXEL, SPACE, colors, statusColor } from "./tokens.js";
import { COLLAPSED_KEY, COLLAPSE_CHOICES_KEY } from "./collapse.js";

// One menu row is 16px text plus its padding. The sector list shows up to
// LIST_ROWS sectors and scrolls past that.
const ROW_H = 28;
const LIST_ROWS = 8;

// Opens at the pointer for a right-click on the sector list or the map,
// which lists the sectors to switch to, or on one sector (a card, a rail
// numeral, a station), which shows that sector's items instead. It stops
// the click there so whatever is underneath doesn't open a second menu.
export function openSectorMenu(cx, sector = null) {
  cx.stop_propagation();
  if (sector) cx.spawn(async () => { await lookUpAgents(sector.machine); });
  const toggle = sector && canToggle(sector);
  openOverlay({
    mod: "flotilla-map",
    props: sector ? { role: "sector-menu", space: sector.id, machine: sector.machine ?? null, name: sector.name, toggle } : { role: "sector-menu" },
    kind: "popup",
    at: "pointer",
    width: 240,
    height: sector ? 144 + (toggle ? ROW_H : 0) : 76 + ROW_H * (Math.min(Math.max(sectorsNow().length, 1), LIST_ROWS) + (shared(PINS_KEY) ? 1 : 0)),
  });
}

// A sector can be collapsed or expanded by hand unless it's the one you're
// in, or a ship there needs you (it would open again at once).
export function canToggle(sector) {
  if (isCollapsed(sector.id)) return true;
  return !sector.active && sector.status !== "blocked" && sector.status !== "done";
}

export function isCollapsed(id) {
  return (shared(COLLAPSED_KEY) ?? []).includes(id);
}

// Collapses a sector, or expands it when it already is. The map and the
// sector list both follow (see collapse.js).
export function toggleCollapse(id) {
  setShared(COLLAPSE_CHOICES_KEY, { ...(shared(COLLAPSE_CHOICES_KEY) ?? {}), [id]: isCollapsed(id) ? "expand" : "collapse" });
}

// The agents New mission can start: only installed ones, most picked first.
// Herdr keeps the answer for a minute, so asking once when a sector's menu
// opens makes the picker quick to appear. If the check fails the picker
// still offers a plain shell.
function lookUpAgents(machine) {
  return knownAgents({ on: machine ?? null })
    .then((list) => list.filter((a) => a.installed).map((a) => ({ key: a.key, name: a.name, run: a.run })))
    .catch(() => []);
}

// New mission's second step: one row per agent, then Shell. Opens where
// New mission was clicked. The menu it came from closes only after the
// picker is open: closing an overlay stops its tasks, the lookup included.
function openMissionPicker(cx, from, space, machine, name) {
  cx.spawn(async () => {
    const agents = await lookUpAgents(machine);
    openOverlay({
      mod: "flotilla-map",
      props: { role: "sector-menu", space, name, agents },
      kind: "popup",
      at: "pointer",
      width: 240,
      height: 44 + ROW_H * Math.min(agents.length + 1, LIST_ROWS),
    });
    closeOverlay(from);
  });
}

// Opens at the pointer for a right-click on one mission row in the sector
// list: the mission's name and Close mission.
export function openMissionMenu(cx, tab, name) {
  cx.stop_propagation();
  openOverlay({
    mod: "flotilla-map",
    props: { role: "sector-menu", tab: tab.id, name },
    kind: "popup",
    at: "pointer",
    width: 240,
    height: 72,
  });
}

// A new sector otherwise starts in the focused terminal's folder; this menu
// asks. New mission asks which agent to start (see openMissionPicker).
// Close sector goes through Herdr's own close, so it asks first while
// terminals are running. With a `tab` prop it is a mission's menu instead,
// and Close mission goes through Herdr's tab close the same way.
export class SectorMenu {
  constructor(_cx, props) {
    this.overlay = props.overlay;
    this.space = props.space;
    this.tab = props.tab;
    this.name = props.name;
    this.toggle = props.toggle;
    this.machine = props.machine;
    this.agents = props.agents;
  }

  item(t, id, text, action, { danger = false } = {}) {
    const c = colors(t);
    return div()
      .id(id)
      .px(SPACE.one)
      .py(SPACE.half)
      .text_color(danger ? c.status.blocked : c.text)
      .hover((s) => s.bg(t.hover).text_color(danger ? c.status.blocked : c.interactive))
      .on_click(action)
      .child(text);
  }

  // Every sector, numbered as in the sector list, with its status square;
  // click one to switch to it.
  sectorList(t) {
    const c = colors(t);
    const sectors = sectorsNow();
    return v_flex()
      .child(div().px(SPACE.one).pb(SPACE.half).text_color(c.heading).child("SECTORS"))
      .child(v_flex().id("menu-sector-list").max_h(ROW_H * LIST_ROWS).overflow_y_scrollbar()
        .when(sectors.length === 0, (el) => el.child(div().px(SPACE.one).py(SPACE.half).text_color(c.faint).child("No sectors yet")))
        .children(sectors.map((s, i) => h_flex()
          .id(`menu-sector-${s.id}`)
          .gap(SPACE.one)
          .px(SPACE.one)
          .py(SPACE.half)
          .items_center()
          .bg(s.active ? t.selected : c.panel)
          .hover((el) => el.bg(t.hover))
          .on_click(() => {
            closeOverlay(this.overlay);
            command("space.select", { id: s.id });
          })
          .child(div().size(SPACE.one).flex_none().bg(s.status ? statusColor(t, s.status) : c.frame))
          .child(div().flex_1().min_w(0).truncate().text_color(s.active ? c.interactive : c.text)
            .child(`${roman(i + 1)} · ${s.name}`)))));
  }

  collapseItem(t) {
    return this.item(t, "menu-collapse", isCollapsed(this.space) ? "Expand sector" : "Collapse sector", () => {
      closeOverlay(this.overlay);
      toggleCollapse(this.space);
    });
  }

  // Pick what the new mission runs: an agent, or a plain shell.
  missionPicker(t) {
    const c = colors(t);
    const start = (argv) => () => {
      closeOverlay(this.overlay);
      command("tab.new", argv ? { space: this.space, argv } : { space: this.space });
    };
    return v_flex().id("mission-picker").size_full().py(SPACE.half).font_family(PIXEL).text_size(16).bg(c.panel)
      .border(1).border_color(c.bevel)
      .child(div().px(SPACE.one).pb(SPACE.half).truncate().text_color(c.faint).child(`New mission in ${this.name}`))
      .child(v_flex().id("mission-picker-list").max_h(ROW_H * LIST_ROWS).overflow_y_scrollbar()
        .children(this.agents.map((a) => this.item(t, `menu-agent-${a.key}`, a.name, start(a.run))))
        .child(this.item(t, "menu-agent-shell", "Shell", start(null))));
  }

  missionMenu(t) {
    const c = colors(t);
    return v_flex().id("mission-menu").size_full().py(SPACE.half).font_family(PIXEL).text_size(16).bg(c.panel)
      .border(1).border_color(c.bevel)
      .child(div().px(SPACE.one).pb(SPACE.half).truncate().text_color(c.faint).child(this.name))
      .child(this.item(t, "menu-close-mission", "Close mission", () => {
        closeOverlay(this.overlay);
        command("tab.close", { id: this.tab });
      }, { danger: true }));
  }

  render() {
    const t = theme();
    const c = colors(t);
    if (this.tab) return this.missionMenu(t);
    if (this.agents) return this.missionPicker(t);
    return v_flex().id("sector-menu").size_full().py(SPACE.half).font_family(PIXEL).text_size(16).bg(c.panel)
      .border(1).border_color(c.bevel)
      .when(this.space, (el) => el
        .child(div().px(SPACE.one).pb(SPACE.half).truncate().text_color(c.faint).child(this.name))
        .child(this.item(t, "menu-new-mission", "New mission…", (_event, cx) => {
          openMissionPicker(cx, this.overlay, this.space, this.machine, this.name);
        })))
      .when(!this.space, (el) => el.child(this.sectorList(t)).child(div().my(SPACE.half).h(1).bg(c.frame)))
      .child(this.item(t, "menu-new-sector-in-folder", "New sector in folder…", () => {
        setShared(NEW_SECTOR_KEY, { at: Date.now() });
        closeOverlay(this.overlay);
      }))
      // Only once something has been dragged: puts every station and L1LY
      // back on the automatic layout.
      .when(!this.space && Boolean(shared(PINS_KEY)), (el) => el.child(this.item(t, "menu-reset-map", "Reset map layout", () => {
        closeOverlay(this.overlay);
        setShared(PINS_KEY, null);
      })))
      .when(this.space && this.toggle, (el) => el.child(this.collapseItem(t)))
      .when(this.space, (el) => el.child(this.item(t, "menu-close-sector", "Close sector", () => {
        closeOverlay(this.overlay);
        command("space.close", { id: this.space });
      }, { danger: true })));
  }
}
