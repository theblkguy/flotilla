import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, shared, openOverlay, closeOverlay } from "herdr";
import { dayKey, debriefKey, emptyDay } from "./fleet.js";
import { PIXEL, SPACE, colors } from "./tokens.js";
import { framed, button } from "./ui.js";

// A sector's row shows at most this many blocks, one per delivery.
const BAR_BLOCKS = 16;

export function openDebrief() {
  openOverlay({ mod: "flotilla-map", props: { role: "debrief" }, kind: "dialog", width: 560, height: 480 });
}

function duration(ms) {
  const minutes = Math.round(ms / 60000);
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}m` : `${minutes}m`;
}

function stat(t, label, value, color) {
  const c = colors(t);
  return v_flex().flex_1().p(SPACE.one).gap(SPACE.half)
    .child(div().text_color(c.faint).child(label))
    .child(div().text_size(24).text_color(color).child(String(value)));
}

// The day's mission debrief: what the fleet did today, from TAD-OHW's
// numbers. They count from when TAD-OHW came online, and reset at midnight.
export class Debrief {
  constructor(_cx, props) {
    this.overlay = props.overlay;
  }

  render() {
    const t = theme();
    const c = colors(t);
    const now = Date.now();
    const saved = shared(debriefKey());
    const usage = shared("flotilla.github-usage");
    const day = saved?.day === dayKey(now) ? saved : emptyDay(dayKey(now));
    const sectors = Object.entries(day.sectors).sort((a, b) => b[1] - a[1]);
    const quiet = day.deliveries + day.alerts + day.launches + day.commits === 0;
    const date = new Date(now).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
    return v_flex()
      .id("flotilla-debrief")
      .size_full()
      .gap(SPACE.two)
      .p(SPACE.two)
      .font_family(PIXEL)
      .text_size(16)
      .bg(c.chrome)
      .child(h_flex().items_center()
        .child(v_flex().flex_1()
          .child(div().text_color(c.text).child("MISSION DEBRIEF"))
          .child(div().text_color(c.faint).child(date)))
        .child(div().id("debrief-close").px(SPACE.half).text_color(c.faint).hover((s) => s.text_color(c.interactive))
          .on_click(() => closeOverlay(this.overlay)).child("×")))
      .child(v_flex().id("debrief-body").flex_1().min_h(0).gap(SPACE.two).overflow_y_scrollbar()
        .child(framed(t, v_flex()
          .child(h_flex()
            .child(stat(t, "DELIVERED", day.deliveries, c.status.done))
            .child(stat(t, "RED ALERTS", day.alerts, c.status.blocked))
            .child(stat(t, "CI FAILURES", day.ciFailures, day.ciFailures ? c.status.blocked : c.quiet)))
          .child(h_flex()
            .child(stat(t, "LAUNCHES", day.launches, c.text))
            .child(stat(t, "CARGO SECURED", day.commits, c.status.working))
            .child(stat(t, "IN FLIGHT", duration(day.flightMs), c.status.working)))))
        .when(quiet, (el) => el.child(div().text_color(c.quiet).child("No missions yet today. TAD-OHW will keep count.")))
        .when(Boolean(day.longest), (el) => el.child(h_flex().gap(SPACE.two)
          .child(div().w(180).flex_none().text_color(c.faint).child("LONGEST MISSION"))
          .child(div().flex_1().min_w(0).truncate().text_color(c.text).child(`${day.longest.name} · ${duration(day.longest.ms)}`))))
        .when(sectors.length > 0, (el) => el
          .child(h_flex().gap(SPACE.two)
            .child(div().w(180).flex_none().text_color(c.faint).child("BUSIEST SECTOR"))
            .child(div().flex_1().min_w(0).truncate().text_color(c.text)
              .child(`${sectors[0][0]} · ${sectors[0][1]} ${sectors[0][1] === 1 ? "delivery" : "deliveries"}`)))
          .child(div().text_color(c.heading).child("DELIVERIES BY SECTOR"))
          .child(framed(t, v_flex().gap(SPACE.half).p(SPACE.one).children(sectors.map(([name, n]) =>
            h_flex().gap(SPACE.one).items_center()
              .child(div().w(160).flex_none().truncate().text_color(c.quiet).child(name))
              .child(h_flex().gap(2).children(Array.from({ length: Math.min(n, BAR_BLOCKS) }, () => div().w(8).h(12).bg(c.status.done))))
              .child(div().text_color(c.text).child(n > BAR_BLOCKS ? `${n}+` : String(n)))))))))
      .child(h_flex().gap(SPACE.one).items_center()
        .child(v_flex().flex_1()
          .child(div().text_color(c.faint).child("Counted since TAD-OHW came online today."))
          .when(Boolean(usage), (el) => el.child(div().text_color(c.faint)
            .tooltip("GitHub allows 5,000 calls an hour. A check where nothing changed is free.")
            .child(`GitHub: ${usage.counted} calls in the last hour, ${usage.free} free`))))
        .child(div().w(120).child(button(t, "debrief-done", "Close", () => closeOverlay(this.overlay)))));
  }
}
