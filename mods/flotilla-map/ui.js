import { div } from "gpui-kit";
import { colors, SPACE } from "./tokens.js";

// The one panel frame: a dark outline with a lit inner top and left edge, so
// panels read as raised pixel bevels. The outline turns interactive when the
// panel is the selected one.
export function framed(t, inner, { selected = false } = {}) {
  const c = colors(t);
  return div()
    .border(1)
    .border_color(selected ? c.interactive : c.frame)
    .bg(c.panel)
    .child(inner.border_t(1).border_l(1).border_color(c.bevel));
}

export function button(t, id, text, action) {
  const c = colors(t);
  return div()
    .id(id)
    .flex_1()
    .py(SPACE.half)
    .text_center()
    .bg(c.panel)
    .border(1)
    .border_color(c.bevel)
    .text_color(c.text)
    .hover((s) => s.bg(t.hover).border_color(c.interactive))
    .on_click(action)
    .child(text);
}
