import { div, image, svg } from "gpui-kit";
import { closeOverlay, notify, panes, run, terminals, theme } from "herdr";

// Herdr supplies hex colors, including themes with an existing alpha channel.
export function colors() {
  const t = theme();
  return /** @type {Record<string, import("gpui-kit").Color>} */ ({
    ...t, blockedFill: t.blocked.slice(0, 7) + "26",
  });
}

export function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

// Keep the terminal ID suffix visible even in narrow rows.
export function addressButton(id, address) {
  return div().id(id).min_w(0).truncate().text_ellipsis_start()
    .tooltip(address).cursor_pointer()
    .on_click((_e, cx) => {
      cx.stop_propagation();
      cx.write_to_clipboard(address);
      notify({ title: "Address copied", body: address, timeout: 1600 });
    })
    .child(address);
}

// The terminal may have exited, moved or gained a pane since the last frame.
export function openTerminal(address, overlay) {
  if (!address) return;
  if (!terminals().some(t => t.address === address && t.state === "live")) {
    notify({ title: "Terminal no longer live", body: address, level: "warning" });
    return;
  }
  const pane = panes().find(p => p.terminal === address)?.pane;
  if (overlay) closeOverlay(overlay);
  if (pane) run("pane.focus", { pane });
  else run("terminal.peek", { terminal: address });
}
