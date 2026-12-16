import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

// Record rows and handlers while letting the real render methods build the view.
function element() {
  const node = { items: [] };
  const view = new Proxy(node, {
    get(target, key) {
      if (key in target) return target[key];
      return (...args) => {
        if (key === "when" && args[0]) args[1](view);
        if (key === "id") node.id = args[0];
        if (key === "on_click") node.click = args[0];
        if (key === "child") node.items.push(args[0]);
        if (key === "children") node.items.push(...args[0]);
        return view;
      };
    },
  });
  return view;
}

function agent(address, status, extra = {}) {
  return { address, status, pane: `pane-${address}`, space: "s1", tab: "tab", seq: 0, ...extra };
}

function terminal(address, parent, status) {
  return { address, parent, status, state: "live" };
}

function render(file, state) {
  const calls = [];
  let order;
  const source = readFileSync(new URL(`../mods/terminal-ids/${file}.js`, import.meta.url), "utf8");
  const View = runInNewContext(source.replace(/^import .*\n/gm, "").replace("export default class", "(class") + "\n)", {
    View: class {},
    div: element, v_flex: element, h_flex: element, svg: element,
    agents: () => state.agents, terminals: () => state.terminals,
    panes: () => state.panes ?? [], spaces: () => [], focused: () => null,
    home: () => "/home/user", theme: () => ({}), shared: () => state.sort, checking: () => false,
    props: () => state.props, layout: () => ({ id: "sidebar", size: { px: state.width ?? 268 } }),
    run: (...args) => calls.push(args), notify: (args) => calls.push(["notify", args]),
    setAgentOrder: (addresses) => { order = Array.from(addresses); },
    localStorage: { getItem: () => state.changed, setItem() {} },
  });
  const instance = new View();
  instance.init({}, { timer: { every() {} } });
  if (state.folded) instance.folded.add(state.folded);
  const nodes = [];
  function walk(view) {
    if (typeof view !== "object" || view === null) return;
    if (typeof view.id === "string") nodes.push(view);
    for (const child of view.items) walk(child);
  }
  walk(instance.render());
  return { calls, order, ids: nodes.map((node) => node.id), node: (id) => nodes.find((node) => node.id === id) };
}

test("wide sidebar nests kept agents, preserves pins and publishes top-level order", () => {
  const state = {
    agents: [agent("t1", "working"), agent("vps/t2", "done"), agent("t3", "idle", { pinned: true })],
    terminals: [terminal("vps/t2", "t1", "idle"), terminal("t3", "t1", "idle"), terminal("t4", "vps/t2", "working")],
  };
  const wide = render("agents", state);
  assert.deepEqual(wide.order, ["t3", "t1"]);
  assert.ok(wide.node("sec-2"));
  assert.equal(wide.node("ag-vps/t2"), undefined);
  wide.node("sub-t1:vps/t2").click();
  wide.node("sub-t1:t4").click();
  assert.deepEqual(wide.calls.map(([name, args]) => [name, args.terminal]), [
    ["pane.focus", "vps/t2"], ["terminal.peek", "t4"],
  ]);
  assert.ok(wide.node("ag-t3"));
  assert.ok(wide.node("sub-t1:t3"));
  assert.ok(!render("agents", { ...state, folded: "t1" }).node("sub-t1:vps/t2"));

  const rail = render("agents", { ...state, width: 76 });
  assert.deepEqual(rail.order, ["t3", "vps/t2", "t1"]);
  assert.ok(rail.node("ag-vps/t2"));
  assert.ok(rail.ids.every((id) => !id.startsWith("sub-")));
});

test("priority uses child urgency, core timestamps, fallback ages and sequence", () => {
  const state = {
    agents: [
      agent("t1", "working", { since: 10, seq: 9 }),
      agent("t2", "idle"), agent("t3", "done"),
      agent("t4", "working", { since: 10, seq: 10 }), agent("t6", "working"),
    ],
    terminals: [terminal("t5", "t2", "error")],
    changed: '{"t6":{"s":"working","at":100}}',
  };
  assert.deepEqual(render("agents", state).order, ["t2", "t3", "t6", "t4", "t1"]);
  assert.deepEqual(render("agents", { ...state, sort: "grouped", changed: "42" }).order,
    ["t1", "t2", "t3", "t4", "t6"]);
});

test("address handlers copy the full remote ID and stop propagation", () => {
  const address = "work-machine/vps-terminal-identifier";
  const sidebar = render("agents", {
    agents: [agent("t1", "idle")], terminals: [terminal(address, "t1", "idle")],
  });
  const pane = render("pane", { props: { pane: "p" }, panes: [{ pane: "p", terminal: address }] });
  for (const [view, id] of [[sidebar, `address-t1:${address}`], [pane, "ph-address-p"]]) {
    const clipboard = [];
    view.node(id).click(null, {
      stop_propagation: () => clipboard.push("stopped"),
      write_to_clipboard: (value) => clipboard.push(value),
    });
    assert.deepEqual(clipboard, ["stopped", address]);
    assert.deepEqual(view.calls.map(([name, args]) => [name, args.title, args.body]),
      [["notify", "Address copied", address]]);
  }
});
