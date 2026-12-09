import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, openOverlay, closeOverlay, pickFolder, shared, setShared } from "herdr";
import { PINS_KEY, command, sectorsNow, roman } from "./fleet.js";
import { PIXEL, SPACE, colors, statusColor } from "./tokens.js";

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
  openOverlay({
    mod: "flotilla-map",
    props: sector ? { role: "sector-menu", space: sector.id, name: sector.name } : { role: "sector-menu" },
    kind: "popup",
    at: "pointer",
    width: 240,
    height: sector ? 144 : 76 + ROW_H * (Math.min(Math.max(sectorsNow().length, 1), LIST_ROWS) + (shared(PINS_KEY) ? 1 : 0)),
  });
}

// A new sector otherwise starts in the focused terminal's folder; this menu
// asks. Close sector goes through Herdr's own close, so it asks first while
// terminals are running.
export class SectorMenu {
  constructor(_cx, props) {
    this.overlay = props.overlay;
    this.space = props.space;
    this.name = props.name;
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

  render() {
    const t = theme();
    const c = colors(t);
    return v_flex().id("sector-menu").size_full().py(SPACE.half).font_family(PIXEL).text_size(16).bg(c.panel)
      .border(1).border_color(c.bevel)
      .when(this.space, (el) => el
        .child(div().px(SPACE.one).pb(SPACE.half).truncate().text_color(c.faint).child(this.name))
        .child(this.item(t, "menu-new-mission", "New mission", () => {
          closeOverlay(this.overlay);
          command("tab.new", { space: this.space });
        })))
      .when(!this.space, (el) => el.child(this.sectorList(t)).child(div().my(SPACE.half).h(1).bg(c.frame)))
      .child(this.item(t, "menu-new-sector-in-folder", "New sector in folder…", () => {
        closeOverlay(this.overlay);
        pickFolder({ prompt: "Choose the new sector's folder" }).then((folder) => {
          if (folder) command("space.new", { folder });
        });
      }))
      // Only once something has been dragged: puts every station and L1LY
      // back on the automatic layout.
      .when(!this.space && Boolean(shared(PINS_KEY)), (el) => el.child(this.item(t, "menu-reset-map", "Reset map layout", () => {
        closeOverlay(this.overlay);
        setShared(PINS_KEY, null);
      })))
      .when(this.space, (el) => el.child(this.item(t, "menu-close-sector", "Close sector", () => {
        closeOverlay(this.overlay);
        command("space.close", { id: this.space });
      }, { danger: true })));
  }
}
