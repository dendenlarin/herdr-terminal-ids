// Derived from Herdr 0.1.13; modified for Terminal IDs. Apache-2.0.
// See LICENSE and NOTICE at the repository root.
// A pane's header, for layouts that frame their panes:
//   { "tab": "active", "pane": { "header": { "content": { "mod": "terminal-ids" } } } }
// The folder and copyable address stay together when the controls appear.

import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { panes, props, run, home, settings } from "herdr";
import { addressButton, colors, icon } from "./terminal.js";

function folder(cwd) {
  if (!cwd) return "";
  const h = home();
  return cwd === h ? "~" : cwd.startsWith(h + "/") ? "~" + cwd.slice(h.length) : cwd;
}

// Herdr already paints the opted-in program fill, including any pane veil.
// Choose the stronger of black and white by relative luminance.
function headerTheme(t, background) {
  if (!background) return t;
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = parseInt(background.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const ink = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#000000" : "#ffffff";
  return {
    ...t, foreground: ink, muted: ink, dim: ink + "da", border: ink + "26", hover: ink + "1f",
    blocked: ink, blockedFill: ink + "26", working: ink, done: ink,
  };
}

export default class Pane extends View {
  init() { this.hovered = false; }

  me() {
    const pane = props()?.pane;
    return panes().find(p => p.pane === pane);
  }

  button(t, id, icon, command, args) {
    return div()
      .id(id)
      .p(3)
      .rounded(4)
      .text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        run(command, args);
      })
      .child(svg(`mods/terminal-ids/${icon}.svg`).size(14));
  }

  render() {
    const p = this.me();
    if (!p) return div();
    const t = headerTheme(colors(), p.program_background);
    const title = p.title !== p.terminal && p.title;
    const name = p.name || ((p.program?.agent || p.program?.shell) && p.program.name) || title || p.program?.name || "shell";
    const width = this.width ?? 800;
    const compact = width < 400;
    const pic = compact ? null : icon(p.program, 14, t.dim);
    const st = p.status;
    const pane = p.pane;
    return h_flex()
      .id(`pane-head-${pane}`)
      .size_full()
      .on_size_change((size, cx) => {
        const width = Math.round(size.width / (Number(settings().zoom) || 1));
        if (width === this.width) return;
        this.width = width;
        cx.notify();
      })
      .px(compact ? 5 : 10)
      .gap(compact ? 4 : 8)
      .items_center()
      .when(!p.program_background, el => el.bg(t.background))
      .border_b(1)
      .border_color(t.border)
      .text_size(12)
      .on_hover((hovered, cx) => { this.hovered = hovered; cx.notify(); })
      .on_click(() => run("pane.focus", { pane }))
      .when(Boolean(pic), (el) => el.child(pic))
      .child(div().min_w(0).max_w(Math.min(260, width * 0.26)).truncate().font_medium().text_color(t.foreground).child(name))
      .when(Boolean(p.cwd), el => el.child(div().min_w(0).truncate().text_ellipsis_start().text_color(t.dim).child(folder(p.cwd))))
      .when(Boolean(p.terminal), el => el.child(addressButton(`ph-address-${pane}`, p.terminal)
        .flex_none().max_w(Math.min(180, Math.max(56, width * 0.26))).px(compact ? 3 : 6).py(2).rounded(4)
        .text_size(11).text_color(t.muted)
        .hover(s => s.bg(t.hover).text_color(t.foreground))))
      .when(Boolean(p.branch) && width >= 500, el => el.child(h_flex().min_w(0).max_w(160)
        .gap(4).items_center().text_color(t.dim).text_size(11)
        .child(svg("mods/workspace-chrome/git-branch.svg").size(12).flex_none())
        .child(div().min_w(0).truncate().child(p.branch))))
      .child(div().flex_1().min_w(0))
      .when(st === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
      .when(st === "blocked", el => el.child(div().flex_none().px(6).h(18).flex().items_center().rounded(5).bg(t.blockedFill).text_size(10.5).font_semibold().text_color(t.blocked).child(compact ? "!" : "Needs you")))
      .when(st === "done", el => el.child(div().size(7).flex_none().rounded(4).bg(t.done)))
      // Reserve exactly four 20px buttons and their gaps, even before hover.
      .child(h_flex().flex_none().w(compact ? 80 : 92).gap(compact ? 0 : 4)
        .when(this.hovered, el => el
          .child(this.button(t, `ph-r-${pane}`, "split-right", "pane.split", { direction: "right", pane }))
          .child(this.button(t, `ph-d-${pane}`, "split-down", "pane.split", { direction: "down", pane }))
          .child(this.button(t, `ph-z-${pane}`, p.zoomed ? "unzoom" : "zoom", "pane.zoom", { pane }))
          .child(this.button(t, `ph-x-${pane}`, "close", "pane.close", { pane }))));
  }
}
