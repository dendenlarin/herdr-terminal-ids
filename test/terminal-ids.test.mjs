import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const read = file => readFileSync(new URL(`../mods/terminal-ids/${file}`, import.meta.url), "utf8");
const manifest = JSON.parse(read("mod.json"));

// Collect real view descriptions and callbacks without a window or a running core.
function element() {
  const node = { items: [], style: {}, events: {} };
  const view = new Proxy(node, {
    get(target, key) {
      if (key in target) return target[key];
      return (...args) => {
        if (key === "when") {
          if (args[0]) args[1](view);
        } else if (key === "child") node.items.push(args[0]);
        else if (key === "children") node.items.push(...args[0]);
        else if (key === "hover") node.style.hover = args[0](element()).style;
        else if (key.startsWith("on_")) node.events[key.slice(3)] = args[0];
        else node.style[key] = args[0] ?? true;
        return view;
      };
    },
  });
  return view;
}

function strings(node) {
  return typeof node === "string" ? [node] : node.items.flatMap(strings);
}

function agent(address, status, extra = {}) {
  return { address, status, pane: `pane-${address}`, space: "s1", tab: "tab", seq: 0, ...extra };
}

function terminal(address, parent, status) {
  return { address, parent, status, state: "live" };
}

function render(state) {
  const storage = state.storage ?? {};
  const calls = [];
  const clipboard = [];
  const scroll = [];
  const input = {
    events: {},
    on(name, fn) { this.events[name] = fn; },
    value() { return this.text; },
    focus() { this.focused = true; },
    release() { this.released = true; },
  };
  const cx = {
    timer: { every() {} }, focus_handle: () => ({ release() {} }),
    notify() {}, stop_propagation() { clipboard.push("stopped"); },
    write_to_clipboard(value) { clipboard.push(value); },
  };
  const host = {
    View: class {},
    div: element, v_flex: element, h_flex: element, svg: element, image: element,
    InputState: { new: () => input }, Input: { new: element },
    ScrollHandle: { new: () => ({ scroll_to_item: i => scroll.push(i), release() {} }) },
    agents: () => state.agents ?? [], terminals: () => state.terminals ?? [],
    panes: () => state.panes ?? [], spaces: () => state.spaces ?? [], focused: () => null,
    home: () => "/home/user", theme: () => ({ background: "#333333", selected: "#445566", blocked: "#ff8833" }),
    shared: key => key === "agents.sort" ? state.sort : undefined,
    setShared: (key, value) => calls.push(["shared", key, value]),
    props: () => state.props, layout: () => ({ id: "sidebar", size: { px: state.width ?? 268 } }),
    layoutOptions: () => state.options ?? {}, settings: () => ({ zoom: state.zoom ?? 1 }),
    checking: () => false, window: () => ({ visible: true }),
    run: (name, args) => calls.push([name, { ...args }]),
    notify: args => calls.push(["notify", { ...args }]),
    openOverlay: args => calls.push(["open", JSON.parse(JSON.stringify(args))]),
    closeOverlay: id => calls.push(["close", id]),
    setAgentOrder: addresses => { ui.order = Array.from(addresses); },
    localStorage: { getItem: key => storage[key], setItem: (key, value) => { storage[key] = value; } },
  };
  const source = file => read(`${file}.js`).replace(/^import .*\n/gm, "");
  const actions = source("terminal").replace(/^export /gm, "");
  Object.assign(host, runInNewContext(`${actions}\n({ addressButton, colors, icon, openTerminal })`, host));
  const load = name => runInNewContext(source(name).replace("export default class", "(class") + "\n)", host);
  host.Agents = load("agents");
  host.Finder = load("find");
  host.Pane = load("pane");
  const Entry = load("main");
  const instance = new Entry();
  instance.init({}, cx);
  const nodes = new Map();
  function walk(node) {
    if (typeof node === "string") return;
    if (node.style.id) {
      assert.ok(!nodes.has(node.style.id), `Duplicate element ID: ${node.style.id}`);
      nodes.set(node.style.id, node);
    }
    node.items.forEach(walk);
  }
  const ui = {
    calls, input, scroll, clipboard, storage,
    redraw() { nodes.clear(); walk(instance.render(cx)); return ui; },
    node: id => nodes.get(id),
    text: id => strings(nodes.get(id)),
    ids: prefix => [...nodes.keys()].filter(id => id.startsWith(prefix)),
    click: id => nodes.get(id).events.click(null, cx),
    hover: (id, on) => nodes.get(id).events.hover(on, cx),
    size: (id, width) => nodes.get(id).events.size_change({ width }, cx),
    type(value) { input.text = value; input.events.change({}, cx); },
    key: key => nodes.get("find-terminal").events.key_down({ key }, cx),
    submit: () => input.events.submit({}, cx),
    close: () => instance.close(cx),
  };
  return ui.redraw();
}

function sidebar(state) {
  return render({ ...state, props: { role: "agents" } });
}

test("wide sidebar nests kept agents, preserves pins and publishes top-level order", () => {
  const state = {
    agents: [agent("t1", "working"), agent("vps/t2", "done"), agent("t3", "idle", { pinned: true })],
    terminals: [terminal("vps/t2", "t1", "idle"), terminal("t3", "t1", "idle"), terminal("t4", "vps/t2", "working")],
    panes: [{ terminal: "vps/t2", pane: "vps/p2" }],
  };
  const wide = sidebar(state);
  assert.deepEqual(wide.order, ["t3", "t1"]);
  assert.ok(wide.node("sec-2"));
  assert.equal(wide.node("ag-vps/t2"), undefined);
  wide.click("sub-t1:vps/t2");
  wide.click("sub-t1:t4");
  assert.deepEqual(wide.calls, [
    ["pane.focus", { pane: "vps/p2" }], ["terminal.peek", { terminal: "t4" }],
  ]);
  assert.ok(wide.node("ag-t3"));
  assert.ok(wide.node("sub-t1:t3"));
  wide.click("fold-t1");
  assert.ok(!wide.redraw().node("sub-t1:vps/t2"));

  const rail = sidebar({ ...state, width: 76 });
  assert.deepEqual(rail.order, ["t3", "vps/t2", "t1"]);
  assert.ok(rail.node("ag-vps/t2"));
  assert.deepEqual(rail.ids("sub-"), []);
  rail.click("ag-vps/t2");
  assert.deepEqual(rail.calls, [["pane.focus", { pane: "pane-vps/t2" }]]);
});

test("priority uses child urgency, core timestamps, fallback ages and sequence", () => {
  const state = {
    agents: [
      agent("t1", "working", { since: 10, seq: 9 }),
      agent("t2", "idle"), agent("t3", "done"),
      agent("t4", "working", { since: 10, seq: 10 }), agent("t6", "working"),
    ],
    terminals: [terminal("t5", "t2", "error")],
    storage: { changed: '{"t6":{"s":"working","at":100}}' },
  };
  assert.deepEqual(sidebar(state).order, ["t2", "t3", "t6", "t4", "t1"]);
  assert.deepEqual(sidebar({ ...state, sort: "grouped", storage: { changed: "42" } }).order,
    ["t1", "t2", "t3", "t4", "t6"]);
});

test("the palette opens the finder and the sort popup stays in the agents view", () => {
  assert.equal(manifest.place, "none");
  const action = manifest.palette.find(p => p.title === "Find terminal");
  assert.equal(action.command, "mod.open");
  assert.deepEqual(action.args, { name: "terminal-ids" });
  assert.equal(manifest.overlay.props.role, "find");
  for (const props of [{ overlay: "dialog" }, { ...manifest.overlay.props, overlay: "dialog" }]) {
    const finder = render({ props });
    assert.ok(finder.input.focused);
    assert.ok(finder.text("find-results").includes("No live terminals"));
    assert.equal(finder.order, undefined);
    finder.key("escape");
    assert.deepEqual(finder.calls, [["close", "dialog"]]);
    finder.close();
    assert.ok(finder.input.released);
  }
  const agents = sidebar({});
  agents.click("ag-sort");
  const spec = agents.calls[0][1];
  assert.deepEqual(spec.props, { role: "agents", sortMenu: true });
  const sort = render({ props: { ...spec.props, overlay: "popup" } });
  sort.click("sort-grouped");
  assert.deepEqual(sort.calls, [["shared", "agents.sort", "grouped"], ["close", "popup"]]);
  assert.equal(sort.order, undefined);
});

function finderState() {
  return {
    props: { overlay: "finder" },
    terminals: [
      { ...terminal("t70"), name: "API logs archive" },
      { ...terminal("host/t7"), name: "release-watch" },
      { ...terminal("t7"), name: "compiler" },
      { ...terminal("t8"), name: "API logs" },
      { ...terminal("host/t9"), name: "worker", title: "Backfill" },
      { ...terminal("t77"), state: "finished", name: "old" },
    ],
    panes: [
      { pane: "p1", terminal: "t7", tab: "tab", name: "Build", title: "Local shell" },
      { pane: "host/p2", terminal: "host/t7", tab: "host/tab", name: "Web", title: "Remote shell" },
      { pane: "p3", terminal: null, tab: "tab", name: "Notes" },
      { pane: "p4", terminal: "t77", tab: "tab", name: "Stale" },
    ],
    spaces: [
      { name: "Client", tabs: [{ id: "tab", name: "Debug" }] },
      { name: "Production", tabs: [{ id: "host/tab", name: "Deploy" }] },
    ],
  };
}

test("exact addresses, local IDs and names outrank prefixes and substrings", () => {
  const ui = render(finderState());
  function search(query) {
    ui.type(query);
    return ui.redraw().ids("find-row-").map(id => id.slice("find-row-".length));
  }
  assert.deepEqual(search(" t7 "), ["t7", "host/t7", "t70"]);
  assert.deepEqual(search("HOST/t7"), ["host/t7"]);
  assert.deepEqual(search("API logs"), ["t8", "t70"]);
  for (const query of ["deploy", "PRODUCTION", "watch", "Web", "remote shell"]) {
    assert.deepEqual(search(query), ["host/t7"]);
  }
  assert.deepEqual(search("backfill"), ["host/t9"]);
  assert.deepEqual(search("client"), ["t7"]);
  assert.deepEqual(search("Notes"), []);
  assert.deepEqual(search("t77"), []);
  assert.ok(ui.text("find-results").includes("No matching terminals"));
  ui.key("down");
  ui.key("up");
  ui.submit();
  assert.deepEqual(ui.calls, []);
});

test("the finder avoids repeating tab and terminal names with different casing", () => {
  const state = finderState();
  state.terminals[2].name = "debug";
  const ui = render(state);
  assert.ok(ui.text("find-row-t7").includes("Client · Debug"));
  assert.ok(!ui.text("find-row-t7").includes("Client · Debug · debug"));
  state.panes[0].name = "Debug";
  assert.ok(ui.redraw().text("find-row-t7").includes("Client"));
});

test("Enter and row clicks focus the current pane, even if it moved or was just attached", () => {
  const state = finderState();
  const ui = render(state);
  ui.type("t7");
  ui.redraw();
  state.panes[0].pane = "p5";
  ui.submit();
  assert.deepEqual(ui.calls, [["close", "finder"], ["pane.focus", { pane: "p5" }]]);

  const other = render(state);
  state.panes.push({ pane: "host/p6", terminal: "host/t9" });
  other.click("find-row-host/t9");
  assert.deepEqual(other.calls, [["close", "finder"], ["pane.focus", { pane: "host/p6" }]]);
});

test("nested helpers can be found by the parent tab without focusing the parent pane", () => {
  const state = finderState();
  state.terminals.push(terminal("host/t10", "host/t7"), terminal("host/t11", "host/t10"));
  const ui = render(state);
  const height = ui.node("find-results").style.h;
  ui.type("Deploy");
  assert.deepEqual(ui.redraw().ids("find-row-"), ["find-row-host/t7", "find-row-host/t10", "find-row-host/t11"]);
  assert.equal(ui.node("find-results").style.h, height);
  assert.ok(ui.text("find-row-host/t11").includes("Production · Deploy"));
  ui.click("find-row-host/t11");
  assert.deepEqual(ui.calls, [["close", "finder"], ["terminal.peek", { terminal: "host/t11" }]]);
});

test("arrows wrap, scroll to the selection and retain the full address across list changes", () => {
  const state = finderState();
  const ui = render(state);
  ui.type("t7");
  ui.redraw();
  ui.key("up");
  ui.key("down");
  ui.key("down");
  assert.deepEqual(ui.scroll, [0, 2, 0, 1]);
  state.terminals.splice(1, 0, terminal("another/t7"));
  assert.equal(ui.redraw().node("find-row-host/t7").style.bg, "#445566");
  state.panes.splice(1, 1);
  ui.submit();
  assert.deepEqual(ui.calls, [["close", "finder"], ["terminal.peek", { terminal: "host/t7" }]]);
});

test("background clicks peek and an immediate pasted address never uses the prior selection", () => {
  const ui = render(finderState());
  ui.click("find-row-host/t9");
  assert.deepEqual(ui.calls, [["close", "finder"], ["terminal.peek", { terminal: "host/t9" }]]);
  const paste = render(finderState());
  paste.type("host/t7");
  paste.submit();
  assert.deepEqual(paste.calls, [["close", "finder"], ["pane.focus", { pane: "host/p2" }]]);
});

test("a stale click or Enter cannot open another terminal that shares the same ID", () => {
  for (const click of [false, true]) {
    const state = finderState();
    const ui = render(state);
    ui.type("t7");
    ui.redraw();
    state.terminals.find(t => t.address === "t7").state = "finished";
    if (click) ui.click("find-row-t7");
    else ui.submit();
    assert.deepEqual(ui.calls, [["notify", { title: "Terminal no longer live", body: "t7", level: "warning" }]]);
    ui.redraw();
    ui.submit();
    assert.equal(ui.calls.length, 1);
    ui.key("down");
    ui.submit();
    assert.deepEqual(ui.calls.slice(1), [["close", "finder"], ["pane.focus", { pane: "host/p2" }]]);
  }
});

test("all ID buttons keep the address suffix, show the full address and copy without focusing", () => {
  const address = "a-very-long-production-machine-name/t7";
  const state = {
    agents: [agent("t1", "idle"), agent(address, "working", { pinned: true })],
    terminals: [terminal(address, "t1", "idle")],
    panes: [{ pane: "p", terminal: address }],
  };
  for (const [view, id] of [
    [sidebar(state), `address-t1:${address}`],
    [sidebar(state), `address-${address}`],
    [render({ ...state, props: { pane: "p" } }), "ph-address-p"],
    [render({ ...state, props: { overlay: "finder" } }), `find-address-${address}`],
  ]) {
    assert.equal(view.node(id).style.text_ellipsis_start, true);
    assert.equal(view.node(id).style.tooltip, address);
    view.click(id);
    assert.deepEqual(view.clipboard, ["stopped", address]);
    assert.deepEqual(view.calls, [["notify", { title: "Address copied", body: address, timeout: 1600 }]]);
  }
});

test("pane names and individual agent titles disambiguate splits while a single agent keeps a named tab", () => {
  const state = {
    agents: [
      agent("t1", "idle", { title: "First title", space_name: "Payments" }),
      agent("t2", "idle", { title: "[ ! ] Fix checkout", space_name: "Payments" }),
      agent("t3", "idle", { pane_name: "Test runner", title: "Third title" }),
    ],
    panes: [
      { terminal: "t1", tab: "tab", name: "API logs", title: "First title" },
      { terminal: "t2", tab: "tab", title: "Second title" },
    ],
    spaces: [{ tabs: [{ id: "tab", name: "Release", named: true }] }],
  };
  const ui = sidebar(state);
  assert.deepEqual(ui.text("ag-t1").slice(0, 3), ["Payments", "t1", "API logs"]);
  assert.deepEqual(ui.text("ag-t2").slice(0, 3), ["Payments", "t2", "Fix checkout"]);
  assert.ok(ui.text("ag-t3").includes("Test runner"));
  state.agents.splice(1);
  assert.ok(ui.redraw().text("ag-t1").includes("Release"));
  state.spaces[0].tabs[0].named = false;
  assert.ok(ui.redraw().text("ag-t1").includes("API logs"));
});

test("shared generic titles still distinguish the terminal and never show a path as a task", () => {
  const program = { name: "Codex", key: "codex" };
  const ui = sidebar({
    agents: [agent("t1", "idle", { title: "~/project", program }), agent("t2", "idle", { title: "Codex", program })],
    spaces: [{ tabs: [{ id: "tab", name: "1", named: false }] }],
  });
  assert.ok(ui.text("ag-t1").includes("Codex · t1"));
  assert.ok(ui.text("ag-t2").includes("Codex · t2"));
});

test("helper defaults follow layout options live and both toggles remember explicit choices by full address", () => {
  const program = { icon: "icons/agent.svg", tint: true };
  const state = {
    agents: [agent("t7", "idle", { program }), agent("host/t7", "idle", { program })],
    terminals: [terminal("t8", "t7", "working"), terminal("host/t8", "host/t7", "idle")],
    storage: { "helpers.folded": "invalid" }, options: { helpers: "folded" },
  };
  const ui = sidebar(state);
  assert.deepEqual(ui.ids("sub-"), []);
  state.options.helpers = "show";
  assert.equal(ui.redraw().ids("sub-").length, 2);
  ui.click("agent-fold-t7");
  assert.deepEqual(ui.redraw().ids("sub-"), ["sub-host/t7:host/t8"]);
  state.options.helpers = "folded";
  assert.deepEqual(ui.redraw().ids("sub-"), []);
  ui.click("fold-host/t7");
  assert.deepEqual(JSON.parse(state.storage["helpers.folded"]), { t7: true, "host/t7": false });
  assert.deepEqual(sidebar(state).ids("sub-"), ["sub-host/t7:host/t8"]);
  assert.deepEqual(ui.calls, []);
});

test("a blocked grandchild marks the folded group and temporarily opens its helper tree", () => {
  const state = {
    agents: [agent("t1", "idle", { program: { icon: "icons/agent.svg", tint: true } })],
    terminals: [terminal("t2", "t1", "idle"), terminal("t3", "t2", "idle")],
    storage: { "helpers.folded": '{"t1":true}' }, sort: "grouped",
  };
  const ui = sidebar(state);
  assert.deepEqual(ui.ids("sub-"), []);
  ui.click("sp-s1");
  state.terminals[1].status = "blocked";
  assert.ok(ui.redraw().text("sp-s1").includes("!"));
  assert.deepEqual(ui.ids("ag-t"), []);
  ui.click("sp-s1");
  assert.ok(ui.redraw().text("sub-t1:t3").includes("Needs you"));
  ui.click("fold-t1");
  ui.click("agent-fold-t1");
  assert.equal(state.storage["helpers.folded"], '{"t1":true}');
  assert.equal(ui.redraw().ids("sub-").length, 2);
  assert.ok(sidebar({ ...state, width: 44 }).text("ag-t1").includes("!"));
  state.terminals[1].status = "done";
  assert.deepEqual(ui.redraw().ids("sub-"), []);
  assert.ok(!ui.text("sp-s1").includes("!"));
  assert.deepEqual(ui.order, ["t1"]);
});

test("only live helpers can force an expansion, including errors under pinned parents", () => {
  const state = {
    agents: [agent("t1", "idle", { pinned: true })],
    terminals: [terminal("host/t2", "t1", "error")],
    options: { helpers: "folded" },
  };
  const ui = sidebar(state);
  assert.ok(ui.text("pinned").includes("!"));
  assert.ok(ui.node("sub-t1:host/t2"));
  state.terminals[0].state = "finished";
  ui.click("sub-t1:host/t2");
  assert.equal(ui.calls[0][0], "notify");
  assert.deepEqual(ui.redraw().ids("sub-"), []);
  assert.ok(!ui.text("pinned").includes("!"));
  assert.equal(ui.storage["helpers.folded"], undefined);
});

test("pinning and unpinning preserve the full address and never focus the row", () => {
  for (const pinned of [false, true]) {
    const ui = sidebar({ agents: [agent("host/t7", "idle", { pinned })] });
    ui.hover("ag-host/t7", true);
    ui.redraw().click("pin-host/t7");
    assert.deepEqual(ui.calls, [["terminal.pin", { terminal: "host/t7", pinned: !pinned }]]);
    assert.ok(!ui.redraw().node("pin-host/t7"));
  }
});

test("the header reserves controls on hover and keeps folder, address and branch in order", () => {
  const state = {
    props: { role: "pane", pane: "p7" }, zoom: 2,
    panes: [{
      pane: "p7", terminal: "host/t7", cwd: "/home/user/repo", branch: "fix/signup",
      name: "API logs", program: { name: "Codex", agent: true },
    }],
  };
  const ui = render(state);
  const header = "pane-head-p7";
  function slots() {
    return ui.node(header).items.map(child => ({ ...child.style }));
  }
  assert.deepEqual(ui.text(header), ["API logs", "~/repo", "host/t7", "fix/signup"]);
  const before = slots();
  assert.equal(before.at(-1).w, 92);
  ui.hover(header, true);
  ui.redraw();
  assert.deepEqual(slots(), before);
  for (const suffix of ["r", "d", "z", "x"]) ui.click(`ph-${suffix}-p7`);
  ui.click(header);
  assert.deepEqual(ui.calls, [
    ["pane.split", { direction: "right", pane: "p7" }], ["pane.split", { direction: "down", pane: "p7" }],
    ["pane.zoom", { pane: "p7" }], ["pane.close", { pane: "p7" }], ["pane.focus", { pane: "p7" }],
  ]);
  ui.size(header, 640);
  assert.deepEqual(ui.redraw().text(header), ["API logs", "~/repo", "host/t7"]);
  assert.equal(slots().at(-1).w, 80);
  ui.size(header, 1200);
  assert.ok(ui.redraw().text(header).includes("fix/signup"));
});

test("program fills stay visible with contrasting ink, and a mod pane has no ID", () => {
  const p = { pane: "p", name: "Notes", terminal: null };
  const ui = render({ props: { pane: "p" }, panes: [p] });
  assert.deepEqual(ui.ids("ph-address-"), []);
  assert.equal(ui.node("pane-head-p").style.bg, "#333333");
  p.terminal = "t7";
  for (const [bg, color] of [["#111111", "#ffffff"], ["#fefefe", "#000000"]]) {
    p.program_background = bg;
    const header = ui.redraw().node("pane-head-p");
    assert.equal(header.style.bg, undefined);
    assert.equal(header.items[0].style.text_color, color);
    assert.equal(ui.node("ph-address-p").style.text_color, color);
  }
});
