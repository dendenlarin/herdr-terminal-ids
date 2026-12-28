// Derived from Herdr 0.1.13; modified for Terminal IDs. Apache-2.0.
// Includes sidebar behavior from Herdr 0.1.21.
// See LICENSE and NOTICE at the repository root.
// Agents in grouped or priority views; parents take their most urgent sub-agent's place.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, terminals, panes, focused, spaces, run, shared, setShared, setAgentOrder, openOverlay, closeOverlay, props, window, layout, layoutOptions, checking } from "herdr";
import { addressButton, colors, icon, openTerminal } from "./terminal.js";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// To the rail (on macOS wide enough for the traffic lights), or back to the width it had.
function toggleSidebar() {
  const width = find(layout(), "sidebar")?.size?.px;
  if (!narrow()) setShared("sidebar.width", width);
  // Mods edited before the rail went by width still read the flag.
  setShared("sidebar.collapsed", !narrow());
  run("layout.resize", { id: "sidebar", px: narrow() ? (shared("sidebar.width") ?? 268) : window()?.platform === "macos" ? 76 : 44 });
}

function readRecord(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "{}");
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
  } catch {
    // A damaged record should not take the whole list down.
  }
  return {};
}

function agentTitle(title, a) {
  const live = (title ?? "").replace(/^(?:\[ [!.] \] |[^\p{L}\p{N}\p{Ps}\p{Pi}~/])+/u, "").trim();
  if (/^[~/]|^[A-Za-z]:\\/.test(live) || live.includes("@") || live === a.address ||
    live === a.program?.name || live.toLowerCase() === a.program?.key) return "";
  return live;
}

// A named tab identifies a single agent. In a split, identify each pane independently.
function agentLabels(list) {
  const byAddress = new Map(panes().map(p => [p.terminal, p]));
  const tabs = new Map(spaces().flatMap(s => s.tabs).map(tab => [tab.id, tab]));
  const counts = new Map();
  for (const a of list) counts.set(a.tab, (counts.get(a.tab) ?? 0) + 1);
  const labels = new Map();
  const seen = new Map();
  for (const a of list) {
    const p = byAddress.get(a.address);
    const tab = tabs.get(a.tab);
    const many = counts.get(a.tab) > 1;
    const tabName = tab?.name || a.tab_name;
    const named = tab?.named ?? (tabName && !/^\d+$/.test(tabName));
    const label = (!many && named && tabName) || a.pane_name || p?.name
      || agentTitle(a.title, a) || agentTitle(p?.title, a) || (many && a.program?.name) || tabName || a.program?.name || "Agent";
    const automatic = !named && label === tabName && /^\d+$/.test(label);
    const key = JSON.stringify(automatic ? [a.space, null] : [a.tab, label]);
    seen.set(key, (seen.get(key) ?? 0) + 1);
    labels.set(a.address, { label, automatic, key });
  }
  for (const a of list) {
    const { label, automatic, key } = labels.get(a.address);
    const repeated = seen.get(key) > 1;
    if (automatic) labels.set(a.address, repeated ? label : a.program?.name || label);
    else labels.set(a.address, repeated ? `${label} · ${a.address}` : label);
  }
  return labels;
}

const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
// A sub-agent without a pane isn't in agents(): its raw word, error counting as
// blocked. It's never done: it reports to its parent, and the parent's done is the news.
const kidStatus = (k, listed) => {
  if (listed.has(k.address)) return listed.get(k.address);
  const s = k.status;
  return s === "error" ? "blocked" : s === "done" ? "idle" : s;
};
const SORTS = [
  { id: "priority", label: "Priority", icon: "clock" },
  { id: "grouped", label: "Grouped by space", icon: "layers" },
];
const sortOf = () => SORTS.find((s) => s.id === shared("agents.sort")) ?? SORTS[0];
const SECTION = { 4: "Needs you", 3: "Done", 2: "Working", 1: "Idle" };
const SECTION_STATUS = { 4: "blocked", 3: "done", 2: "working" };

function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

export default class Agents extends View {
  init(_props, cx) {
    if (props()?.sortMenu) return;
    this.folded = new Set();
    // Each agent's last state and when it changed (ms), kept across restarts.
    this.changed = readRecord("changed");
    if (!checking()) cx.timer.every(30000, (cx) => { if (window()?.visible) cx.notify(); });
  }

  // Stamps agents whose state changed. Done and idle count as one: looking at a
  // finished agent turns done into idle, and looking isn't the agent doing anything.
  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const s = a.status === "done" ? "idle" : a.status;
      if (this.changed[a.address]?.s === s) continue;
      this.changed[a.address] = { s, at: now };
      dirty = true;
    }
    if (!dirty || checking()) return;
    // Gone and old: the list alone is empty right after a start.
    const listed = new Set(list.map((a) => a.address));
    const expired = Object.keys(this.changed).filter(k => !listed.has(k) &&
      (!Number.isFinite(this.changed[k]?.at) || now - this.changed[k].at > 30 * 86400000));
    if (expired.length) {
      const choices = readRecord("helpers.folded");
      for (const k of expired) {
        delete this.changed[k];
        delete choices[k];
      }
      localStorage.setItem("helpers.folded", JSON.stringify(choices));
    }
    localStorage.setItem("changed", JSON.stringify(this.changed));
  }

  since(a) {
    return a.since ?? this.changed[a.address]?.at ?? 0;
  }

  sortMenu(t) {
    const on = sortOf().id;
    return v_flex()
      .w_full()
      .p(5)
      .bg(t.popover)
      .text_size(12.8)
      .child(div().px(8).pt(4).pb(6).text_size(11).text_color(t.dim).child("Sort agents"))
      .children(SORTS.map((s) => h_flex()
        .id(`sort-${s.id}`)
        .h(31)
        .px(8)
        .gap(9)
        .rounded(7)
        .items_center()
        .text_color(t.foreground)
        .hover((el) => el.bg(t.hover))
        .on_click(() => {
          setShared("agents.sort", s.id);
          closeOverlay(props().overlay);
        })
        .child(svg(`mods/workspace-chrome/${s.icon}.svg`).size(14).flex_none().text_color(t.muted))
        .child(div().flex_1().child(s.label))
        .when(s.id === on, (el) => el.child(svg("mods/workspace-chrome/check.svg").size(14).flex_none().text_color(t.foreground)))));
  }

  // Live sub-agents of `addr`, depth first, each with the tree lines in front of it.
  tree(children, addr, lead = []) {
    const kids = children.get(addr) ?? [];
    return kids.flatMap((k, i) => {
      const last = i === kids.length - 1;
      return [
        { t: k, lines: [...lead, last ? "└" : "├"] },
        ...this.tree(children, k.address, [...lead, last ? "" : "│"]),
      ];
    });
  }

  address(t, address, id = address) {
    return addressButton(`address-${id}`, address).self_start().max_w_full()
      .text_size(11).text_color(t.accent).hover(s => s.text_color(t.foreground));
  }

  subRow(t, s, root, shown, compact, listed, labels) {
    const k = s.t;
    const st = kidStatus(k, listed);
    const pic = icon(k.program, 14, t.foreground);
    const on = k.address === shown;
    const id = `${root}:${k.address}`;
    return h_flex()
      .id(`sub-${id}`)
      .pl(39)
      .pr(8)
      .rounded(8)
      .h(40)
      .flex_none()
      .gap(0)
      .items_center()
      .text_size(12.5)
      .when(on, (el) => el.bg(t.raised))
      .hover((s) => s.bg(t.hover))
      .on_click(() => openTerminal(k.address))
      .children(s.lines.map(l => div().self_start().mt(-4).w(9).h(17).mr(4).flex_none()
        .when(Boolean(l), el => el.border_l(1.5).border_color(t.input))
        .when(l === "└" || l === "├", el => el.border_b(1.5).rounded_bl(6))))
      .when(Boolean(pic), el => el.child(div().mr(8).child(pic)))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().truncate().text_color(on ? t.foreground : t.muted).child(k.name || labels.get(k.address) || k.template || k.program?.name || k.address))
        .child(this.address(t, k.address, id)))
      .child(this.status(t, { status: st }, compact));
  }

  // compact: a ! for blocked where a header already says "Needs you".
  status(t, a, compact = false) {
    const color = t[a.status] ?? t.dim;
    if (a.status === "working") return svg("mods/workspace-chrome/spinner.svg").size(12).mx(1).flex_none().text_color(t.working).spin(900);
    if (a.status === "blocked" && compact) return div().size(14).flex_none().rounded(4).bg(t.blockedFill).text_size(10.5).font_bold().text_color(t.blocked).flex().items_center().justify_center().child("!");
    if (a.status === "blocked") return div().flex_none().px(6).h(18).rounded(5).bg(t.blockedFill).text_size(10.5).font_semibold().text_color(t.blocked).flex().items_center().child("Needs you");
    // Idle: a ring; done: a dot.
    if (a.status === "idle") return div().size(7).mx(3).flex_none().rounded(4).border(1.5).border_color(t.idle ?? t.dim);
    return div().size(7).mx(3).flex_none().rounded(4).bg(a.status === "done" ? color : t.dim + "00");
  }

  render(cx) {
    const t = colors();
    if (props()?.sortMenu) return this.sortMenu(t);
    const collapsed = narrow();
    const sort = sortOf();
    let list = agents();
    const labels = collapsed ? null : agentLabels(list);
    const listed = new Map(list.map((a) => [a.address, a.status]));
    const children = new Map();
    for (const k of terminals()) {
      if (k.state !== "live" || !k.parent) continue;
      if (!children.has(k.parent)) children.set(k.parent, []);
      children.get(k.parent).push(k);
    }
    const trees = new Map(list.map((a) => [a.address, this.tree(children, a.address)]));
    const shown = focused()?.agent;
    const now = Date.now();
    this.track(list, now);
    // Keep a separate row for pins and for every pane in the rail, where trees are hidden.
    if (!collapsed) {
      const nested = new Set([...trees.values()].flatMap((subs) => subs.map((s) => s.t.address)));
      list = list.filter((a) => a.pinned || !nested.has(a.address));
    }
    const byPriority = sort.id === "priority";
    // A sub-agent's done mark belongs to its own row.
    const kidRank = (k) => {
      const s = kidStatus(k, listed);
      return RANK[s === "done" ? "idle" : s] ?? 0;
    };
    const urgency = new Map(list.map((a) => [
      a.address, Math.max(RANK[a.status] ?? 0, ...trees.get(a.address).map((s) => kidRank(s.t))),
    ]));
    const rankOf = (a) => urgency.get(a.address);
    if (byPriority) list = [...list].sort((x, y) => rankOf(y) - rankOf(x) || this.since(y) - this.since(x) || y.seq - x.seq);
    const pinned = list.filter((a) => a.pinned);
    const rest = list.filter((a) => !a.pinned);
    list = [...pinned, ...rest];
    setAgentOrder(list.map((a) => a.address));

    const choices = readRecord("helpers.folded");
    const startFolded = layoutOptions().helpers === "folded";
    const withKids = (a, i) => {
      const subs = trees.get(a.address);
      if (collapsed || !subs.length) return [row(a, i)];
      const top = subs.map(s => kidStatus(s.t, listed))
        .reduce((m, s) => ((RANK[s] ?? 0) > (RANK[m] ?? 0) ? s : m), null);
      const forced = top === "blocked";
      const choice = choices[a.address];
      const open = forced || !(typeof choice === "boolean" ? choice : startFolded);
      const toggle = (_e, cx) => {
        cx.stop_propagation();
        if (forced) return;
        // Other copies may have saved a choice since we rendered.
        localStorage.setItem("helpers.folded", JSON.stringify({ ...readRecord("helpers.folded"), [a.address]: open }));
        cx.notify();
      };
      const parent = row(a, i, { top, forced, open, toggle, count: subs.length });
      if (!open) return [parent];
      return [parent, ...subs.map(s => this.subRow(t, s, a.address, shown, byPriority, listed, labels))];
    };

    const fold = (a, { top, forced, open, toggle, count }) => {
      return div()
        .id(`fold-${a.address}`)
        .h(18)
        .px(3)
        .gap(3)
        .flex()
        .items_center()
        .rounded(4)
        .text_size(11)
        .text_color(open ? t.dim : (t[top] ?? t.dim))
        .when(!forced, el => el.cursor_pointer().hover(s => s.bg(t.hover).text_color(t.foreground)))
        .on_click(toggle)
        .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(11).flex_none())
        .when(!open, el => el.child(String(count)));
    };

    const row = (a, i, helpers) => {
      if (collapsed) {
        return h_flex()
          .id(`ag-${a.address}`)
          .h(26)
          .px(8)
          .flex_none()
          .items_center()
          .gap(4)
          .hover((s) => s.bg(t.hover))
          .on_click(() => run("pane.focus", { pane: a.pane }))
          .child(div().flex_1().min_w(0).whitespace_nowrap().text_right().text_color(t.muted).child(String(i + 1)))
          .child(h_flex().w(14).flex_none().items_center().justify_center()
            .child(this.status(t, rankOf(a) === RANK.blocked ? { status: "blocked" } : a, true)));
      }
      const pic = icon(a.program, 16, t.foreground);
      const when = this.since(a);
      const idle = a.status === "idle" && !a.focused;
      const isPinned = a.pinned;
      const pin = div()
        .id(`pin-${a.address}`)
        .flex_none()
        .p(2)
        .rounded(4)
        .text_color(t.dim)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(isPinned ? "Unpin" : "Pin to the top")
        .on_click((_e, cx) => {
          cx.stop_propagation();
          run("terminal.pin", { terminal: a.address, pinned: !isPinned });
          // The row moves away from under the pointer, and no hover-out comes.
          this.hovered = null;
          cx.notify();
        })
        .child(svg(`mods/workspace-chrome/${isPinned ? "pin-off" : "pin"}.svg`).size(13));
      const name = a.space_name || "Workspace";
      const subtitle = labels.get(a.address);
      return h_flex()
        .id(`ag-${a.address}`)
        .px(8)
        .h(44)
        .flex_none()
        .rounded(8)
        .items_center()
        .gap(9)
        .when(a.focused, (el) => el.bg(t.selected))
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_hover((on, cx) => {
          if (on) this.hovered = a.address;
          else if (this.hovered === a.address) this.hovered = null;
          cx.notify();
        })
        .on_click(() => run("pane.focus", { pane: a.pane }))
        .when(Boolean(pic), el => el.child(div().id(`agent-fold-${a.address}`)
          .when(Boolean(helpers), el => el.on_click(helpers.toggle)).child(pic)))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(h_flex().w_full().min_w(0).gap(6).items_center()
            .child(div().flex_1().min_w(0).truncate().text_color(idle ? t.muted : t.foreground).child(name))
            .child(this.address(t, a.address).flex_none().max_w(110)))
          .child(h_flex().w_full().min_w(0).gap(5).items_center()
            .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(subtitle))
            .when(Boolean(helpers), el => el.child(fold(a, helpers)))
            .when(this.hovered === a.address, el => el.child(pin))
            .when(this.hovered !== a.address && Boolean(when), el => el.child(div().flex_none().text_size(11).text_color(t.dim).child(duration(now - when))))
            .child(this.status(t, a, byPriority && !isPinned))));
    };

    // Groups in list order: spaces (grouped) or priority sections. Agents of a
    // space are next to each other in agents(), so neighbours make a group.
    const groups = pinned.length ? [{ id: "pinned", label: "Pinned", status: null, members: pinned }] : [];
    for (const a of rest) {
      const r = rankOf(a) || RANK.idle;
      const id = byPriority ? `sec-${r}` : `sp-${a.space}`;
      if (groups.at(-1)?.id === id) groups.at(-1).members.push(a);
      else groups.push({ id, label: byPriority ? SECTION[r] : a.space_name || "", status: byPriority ? SECTION_STATUS[r] : null, members: [a] });
    }

    // A group's header; it folds the group. Folded, it says how many and the most urgent state.
    const header = (g) => {
      const open = !this.folded.has(g.id);
      const top = SECTION_STATUS[g.members.reduce((rank, a) => Math.max(rank, rankOf(a)), 0)];
      return h_flex()
        .id(g.id)
        .px(8)
        .pt(8)
        .h(30)
        .flex_none()
        .gap(6)
        .items_center()
        .text_size(11)
        .font_medium()
        .cursor_pointer()
        .hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => {
          open ? this.folded.add(g.id) : this.folded.delete(g.id);
          cx.notify();
        })
        .child(div().truncate().text_color(t[g.status] ?? t.dim).child(g.label))
        .when(byPriority || !open, (el) => el.child(div().text_color(t.dim).child(String(g.members.length))))
        .child(div().flex_1())
        .when(!g.status && (top === "blocked" || (!open && Boolean(top))), el => el.child(this.status(t, { status: top }, true)))
        .when(!open, el => el.child(svg("mods/workspace-chrome/chevron-right.svg").size(11).flex_none().text_color(t.dim)));
    };
    const rows = collapsed
      ? list.flatMap(withKids)
      : groups.flatMap((g) => [header(g), ...(this.folded.has(g.id) ? [] : g.members.flatMap(withKids))]);

    return v_flex()
      .size_full()
      .min_h(0)
      .bg(t.chrome)
      .border_t(1)
      .border_color(t.border)
      .text_size(13)
      .when(!collapsed, (el) =>
        el.child(
          h_flex()
            .px(16)
            .h(41)
            .pt(14)
            .pb(5)
            .flex_none()
            .items_center()
            .justify_between()
            .child(div().text_size(11.5).font_medium().text_color(t.dim).child("Agents"))
            .child(
              div()
                .id("ag-sort")
                .text_size(11)
                .text_color(t.dim)
                .hover((s) => s.text_color(t.foreground))
                .on_click(() => openOverlay({ mod: "terminal-ids", kind: "popup", width: 200, height: 140, props: { role: "agents", sortMenu: true } }))
                .tooltip(`Sort agents: ${sort.label}`)
                .child(svg(`mods/workspace-chrome/${sort.icon}.svg`).size(14)),
            ),
        ),
      )
      .when(list.length === 0 && !collapsed, (el) =>
        el.child(div().px(12).text_size(12).text_color(t.dim).child("No agent status yet. Agents show up here when they report their status. Older versions and agents inside tmux may not.")),
      )
      .child(v_flex().id("ag-list").flex_1().min_h(0).px(collapsed ? 0 : 8).overflow_y_scrollbar().mode("always").children(rows))
      .when(collapsed, (el) =>
        el.child(
          h_flex()
            .h(28)
            .items_center()
            .justify_center()
            .child(
              div()
                .id("collapse")
                .text_size(13)
                .text_color(t.dim)
                .hover((s) => s.text_color(t.foreground))
                .on_click(toggleSidebar)
                .child("»"),
            ),
        ),
      );
  }
}
