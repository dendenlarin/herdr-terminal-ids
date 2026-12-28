import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, Input, InputState, ScrollHandle } from "gpui-base";
import { closeOverlay, panes, props, spaces, terminals } from "herdr";
import { addressButton, colors, openTerminal } from "./terminal.js";

function rank(query, address, names) {
  if (!query) return 0;
  const full = address.toLowerCase();
  const id = full.slice(full.lastIndexOf("/") + 1);
  if (full === query) return 0;
  if (id === query) return 1;
  const labels = names.filter(Boolean).map(name => name.toLowerCase());
  if (labels.includes(query)) return 2;
  if (full.startsWith(query) || id.startsWith(query)) return 3;
  if (labels.some(s => s.startsWith(query))) return 4;
  if (full.includes(query) || labels.some(s => s.includes(query))) return 5;
  return -1;
}

function results(filter) {
  const query = filter.trim().toLowerCase();
  const byAddress = new Map(panes().filter(p => p.terminal).map(p => [p.terminal, p]));
  const live = new Map();
  for (const t of terminals()) {
    if (t.state === "live" && t.address) live.set(t.address, t);
  }
  const tabs = new Map();
  for (const space of spaces()) {
    for (const tab of space.tabs) tabs.set(tab.id, { space: space.name, tab: tab.name });
  }
  const matches = [];
  for (const t of live.values()) {
    const pane = byAddress.get(t.address);
    // A background helper belongs to its ancestor's tab but still opens in Peek.
    let location = pane;
    let parent = t.parent;
    for (let depth = 0; !location && parent && depth < live.size; depth++) {
      location = byAddress.get(parent);
      parent = live.get(parent)?.parent;
    }
    const { space, tab } = tabs.get(location?.tab) ?? {};
    const program = pane?.program?.name || t.program?.name;
    const names = [pane?.name, t.name, pane?.title, t.title, program, space, tab];
    const score = rank(query, t.address, names);
    if (score < 0) continue;
    const title = pane?.name || t.name || (pane?.title !== t.address && pane?.title)
      || (t.title !== t.address && t.title) || program || "Terminal";
    // A shell often shares its name with the tab that adopted it.
    const labels = new Set([title.toLowerCase()]);
    const context = [space, tab, t.name].filter(name => {
      if (!name || labels.has(name.toLowerCase())) return false;
      labels.add(name.toLowerCase());
      return true;
    }).join(" · ");
    matches.push({ address: t.address, title, context, pane: pane?.pane, score });
  }
  return matches.sort((a, b) => a.score - b.score);
}

export default class Finder extends View {
  init(_options, cx) {
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    this.input = InputState.new({ placeholder: "Address, name, space or tab" });
    this.query = "";
    this.listHeight = null;
    this.selected = undefined;
    this.input.on("change", (_event, cx) => {
      this.query = this.input.value();
      this.selected = undefined;
      this.scroll.scroll_to_item(0);
      cx.notify();
    });
    this.input.on("submit", () => {
      // A paste and Enter can arrive before the first render of the new query.
      const address = this.selected === undefined ? results(this.query)[0]?.address : this.selected;
      openTerminal(address, props().overlay);
    });
    this.input.focus();
  }

  close() {
    this.input.release();
    this.scroll.release();
    this.handle.release();
  }

  key(key, rows, cx) {
    if (key === "escape") {
      cx.stop_propagation();
      closeOverlay(props().overlay);
      return;
    }
    if (key !== "up" && key !== "down") return;
    cx.stop_propagation();
    if (!rows.length) return;
    const index = rows.findIndex(r => r.address === this.selected);
    const next = key === "down" ? (index + 1) % rows.length : (index <= 0 ? rows.length : index) - 1;
    this.selected = rows[next].address;
    this.scroll.scroll_to_item(next);
    cx.notify();
  }

  row(t, row) {
    const { address, title, context, pane } = row;
    const selected = this.selected === address;
    return h_flex().id(`find-row-${address}`).h(44).px(9).gap(10).flex_none()
      .rounded(7).items_center().cursor_pointer()
      .when(selected, el => el.bg(t.selected))
      .hover(s => s.bg(t.hover))
      .on_click(() => openTerminal(address, props().overlay))
      .child(div().w(3).h(22).flex_none().rounded(2).when(selected, el => el.bg(t.accent)))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().truncate().font_medium().text_color(t.foreground).child(title))
        .child(div().truncate().text_size(11).text_color(t.muted).child(context || (pane ? "Pane" : "Background"))))
      .when(!pane, el => el.child(div().flex_none().text_size(11).text_color(t.dim).child("Peek")))
      .child(addressButton(`find-address-${address}`, address).max_w(186).flex_none()
        .px(7).py(3).rounded(5).bg(t.raised).text_size(12).font_medium().text_color(t.accent)
        .hover(s => s.text_color(t.foreground)));
  }

  render() {
    const t = colors();
    const rows = results(this.query);
    // Keep the search field stationary as rows disappear while typing.
    this.listHeight ??= 44 * Math.min(7, Math.max(2, rows.length));
    // Keep an address, never an index that could now belong to another machine.
    if (this.selected === undefined) this.selected = rows[0]?.address;
    const selected = rows.find(r => r.address === this.selected);
    if (!selected && this.selected) this.selected = null;
    return v_flex().id("find-terminal").track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e.key, rows, cx))
      .w_full().min_h(0).p(14).gap(10).bg(t.popover).text_size(13)
      .child(h_flex().px(2).gap(8).items_center().flex_none()
        .child(div().font_semibold().text_size(15).text_color(t.foreground).child("Find terminal"))
        .child(div().flex_1().text_size(11).text_color(t.dim).child(String(rows.length)))
        .child(div().id("find-close").px(6).py(2).rounded(5).text_size(11).text_color(t.muted)
          .cursor_pointer().hover(s => s.bg(t.hover)).on_click(() => closeOverlay(props().overlay)).child("Esc")))
      .child(h_flex().h(36).px(10).gap(8).items_center().flex_none().rounded(8).border_1()
        .border_color(t.accent).bg(t.background)
        .child(svg("mods/workspace-chrome/search.svg").size(15).flex_none().text_color(t.dim))
        .child(Input.new(this.input).flex_1().h_full().text_size(13).text_color(t.foreground)))
      .child(v_flex().id("find-results").h(this.listHeight).min_h(0)
        .overflow_y_scrollbar().mode("hover").track_scroll(this.scroll)
        .children(rows.map(row => this.row(t, row)))
        .when(!rows.length, el => el.items_center().justify_center().text_color(t.muted)
          .child(this.query.trim() ? "No matching terminals" : "No live terminals")))
      .child(h_flex().px(2).pt(9).gap(14).flex_none().border_t(1).border_color(t.border)
        .text_size(11).text_color(t.muted)
        .child("↑ ↓  Select")
        .when(Boolean(selected), el => el.child(selected.pane ? "Enter  Focus pane" : "Enter  Peek"))
        .child(div().flex_1())
        .child("Click an ID to copy"));
  }
}
