<div align="center">

<img src=".github/logo.svg" alt="" width="80">

# Terminal IDs for Herdr

**The right terminal, one click away.**

[![Herdr mod](https://img.shields.io/badge/Herdr-mod-5b7cfa)](https://herdr.dev/mods)
[![Apache 2.0](https://img.shields.io/badge/license-Apache_2.0-lightgrey)](LICENSE)

<img src="preview.png" alt="Workspace and terminal ID above the tab title in the agent sidebar" width="343">

</div>

A mod for [Herdr](https://herdr.dev), the desktop app for running coding agents side by side. See which terminal belongs to each agent and copy its address to point another agent at it.

No hooks, no setup scripts — one mod for your pane headers and agent list.

## How it works

- **Agent list:** workspace and clickable terminal ID on the first line; tab title, age and status below. Sub-agents show their IDs too.
- **Pane header:** clickable terminal ID beside the program and folder, with the usual split, zoom and close controls.

Click an ID to copy it and see **Address copied**. An ID such as `t51` identifies a terminal, not a tab or pane. Remote addresses retain their machine prefix (`vps/t51`), including when copied. Long addresses may be truncated on screen but are copied in full.

## Install

Compatible with Herdr 0.1.21.

Ask the agent running in Herdr:

```text
Read ~/.config/herdr-app/AGENTS.md, then install
https://github.com/dendenlarin/herdr-terminal-ids using its RECIPE.md.
Preserve my existing layout and panels.
```

It adds the sidebar and pane header views to your personal layout, preserving your other panels.

<details>
<summary>By hand</summary>

Copy `mods/terminal-ids/` into your app home's `mods/` directory (default `~/.config/herdr-app`, or `$HERDR_APP_HOME`). Back up any existing copy; write `mod.json` before `main.js` to prevent automatic docking.

Edit a personal layout. If yours is shipped, clone it first (this switches to the copy):

```sh
herdr-app do layout.clone '{"name":"main","as":"main-terminal-ids"}'
```

Save the original sidebar and pane header settings for uninstall. In Herdr 0.1.21, find the block with `id: "agents"` (its mod is `sheet-side` in the default layout). Set only that block’s content to the following value.

```json
{ "mod": "terminal-ids", "props": { "role": "agents" } }
```

For the pane header, find the block with `content.tab: "active"` and set `content.pane.header` to:

```json
{
  "content": { "mod": "terminal-ids", "props": { "role": "pane" } },
  "reveal": "always",
  "height": 30,
  "position": "top"
}
```

Set `content.pane.lone` to `true` to show the header with only one pane. Preserve unrelated fields and panels. Either placement can be used independently; both use the same installed mod.

```sh
herdr-app check ~/.config/herdr-app/mods/terminal-ids
herdr-app status
```

</details>

## What it touches

- **Reads** Herdr's live agents, terminals, panes and workspace names.
- **Writes to the clipboard** when you click an address; shows an **Address copied** notification.
- **Stores** status ages in Herdr's per-mod local storage as a fallback for missing core timestamps. Sorting and sidebar settings use Herdr's shared state.
- **Changes your personal layout** during installation to add the two views.
- No network requests, external programs or agent hooks.

## Upgrade from Pane Info

Install `terminal-ids` first. Replace `agents-address` references with `terminal-ids` and add `props.role: "agents"`. Replace `pane-address` references with `terminal-ids` and add `props.role: "pane"`. Preserve other props and layout fields. After checking the new layout, remove old mod folders only if no layouts reference them. Sidebar state-age tracking starts fresh after migration.

## Uninstall

Restore the original sidebar content, pane header and `lone` setting. In the default Herdr 0.1.21 layout the sidebar uses `{ "mod": "sheet-side", "props": { "part": "agents" } }` and the header uses `sheet-pane`. Remove `mods/terminal-ids/` once no layouts reference it.

## Good to know

- IDs identify terminals, not agent conversation sessions. This mod does not resume conversations.
- Sorting, pins, focus, sub-agent folding and the narrow sidebar rail follow Herdr's agents list.
- A sub-agent with a pane appears in its parent's tree in the wide sidebar. Pins keep their own row, and the narrow rail lists every agent with a pane.
- Clicking an ID copies it without selecting a different agent.

## Development

`main.js` selects the view from `props.role`; `agents.js` and `pane.js` implement the two views. The sort popup uses the agents role too. Run `node --test` for the sidebar and clipboard regressions and `herdr-app check mods/terminal-ids` for the initial render. To verify the live UI, inspect both placements in a personal layout and try the sort menu and ID copying.

## License and credits

Licensed under [Apache-2.0](LICENSE), including the modifications to Herdr's `agents` and `pane` mods; see [NOTICE](NOTICE). Icon terms are included in [THIRD-PARTY-NOTICES](THIRD-PARTY-NOTICES).
