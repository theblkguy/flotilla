import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { theme, hc, closeOverlay, setShared } from "herdr";
import { REPORT, label, fleetNow, command, demoOn } from "./fleet.js";
import { PIXEL, SPACE, colors } from "./tokens.js";

// The menu a right-click on a ship opens at the pointer. Interrupt stops the
// agent's current turn, so it asks first; closing the tab goes through
// Herdr's own close, which confirms when an agent is still running.
export class ShipMenu {
  constructor(_cx, props) {
    this.address = props.address;
    this.overlay = props.overlay;
    this.confirmingInterrupt = false;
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

  done() {
    closeOverlay(this.overlay);
  }

  render() {
    const t = theme();
    const c = colors(t);
    const a = fleetNow().find((x) => x.address === this.address);
    const menu = v_flex().id("ship-menu").size_full().py(SPACE.half).font_family(PIXEL).text_size(16).bg(c.panel)
      .border(1).border_color(c.bevel);
    if (!a) return menu.child(div().px(SPACE.one).text_color(c.faint).child("That ship has left."));

    return menu
      .child(div().px(SPACE.one).pb(SPACE.half).truncate().text_color(c.faint).child(label(a)))
      .child(this.item(t, "menu-go", "Go to tab", () => {
        command("agent.focus", { terminal: a.address });
        this.done();
      }))
      .child(this.item(t, "menu-report", "Report", () => {
        setShared(REPORT, { address: a.address, at: Date.now() });
        this.done();
      }))
      .child(this.item(t, "menu-rename", "Rename mission…", () => {
        command("tab.rename", { id: a.tab });
        this.done();
      }))
      .child(this.confirmingInterrupt
        ? this.item(t, "menu-interrupt-yes", "Really interrupt?", () => {
          if (!demoOn()) hc(["interrupt", a.address]).catch(() => null);
          this.done();
        }, { danger: true })
        : this.item(t, "menu-interrupt", "Interrupt", (_e, cx) => {
          this.confirmingInterrupt = true;
          cx.notify();
        }))
      .child(this.item(t, "menu-close", "Close tab", () => {
        command("tab.close", { id: a.tab });
        this.done();
      }, { danger: true }));
  }
}
