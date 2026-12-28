<div align="center">

<img src=".github/logo.svg" alt="" width="80">

# Terminal IDs for Herdr

**Find a live terminal by address. Click its ID to copy it.**

[![Herdr mod](https://img.shields.io/badge/Herdr-mod-5b7cfa)](https://herdr.dev/mods)
[![Apache 2.0](https://img.shields.io/badge/license-Apache_2.0-lightgrey)](LICENSE)

<img src="preview.gif" alt="Copying a remote terminal address and finding its pane in Herdr" width="840">

[Static preview](preview.png)

</div>

When an agent says “check `vps/t7`”, open the [Herdr](https://herdr.dev) command palette, choose **Find terminal**, paste the address and press **Enter**. You can also search by terminal name, pane name, title, program, space or tab.

## Find a terminal

| Action | Result |
| --- | --- |
| Type `t7` | Local `t7` comes first, then remote matches such as `vps/t7`, ahead of partial matches like `t70`. |
| Type `vps/t7` | The full address on that machine comes first. |
| Press ↑ or ↓ | Move through the results. |
| Press Enter or click a row | Focus its pane, or **Peek** at a live background terminal without adding a pane. |
| Click an ID | Copy the entire address and see **Address copied**. Focus stays put and the finder stays open. |
| Press Esc | Close the finder. |

The finder checks the full address again before jumping. If the selected terminal exits, it won't redirect you to another machine with the same ID. Search works without changing `keys.json` or adding anything to a layout.

## Keep IDs in view

- **Pane headers** show the pane name, folder and clickable ID together on the left. The Git branch follows when space permits. The ID stays put as split, zoom and close controls appear. Hover over a shortened address to see it in full.
- **The agent list** shows the space and ID on the first line. A single agent keeps a named tab's title below. Agents sharing a tab get their own pane names or task titles.
- **Helpers** start shown or folded according to the layout's Helpers option. Click the chevron or program icon to save a choice for that agent. A blocked helper temporarily reveals the tree. A collapsed group gets a `!` until the request clears.
- **Pins and navigation** follow the sidebar order. In the wide list a helper with a pane appears in the tree. Pinned helpers also get their own row. The narrow rail lists every agent with a pane.

## Install

Tested with Herdr 0.1.21. Ask your agent in Herdr to install the mod.

```text
Read ~/.config/herdr-app/AGENTS.md, then install
https://github.com/dendenlarin/herdr-terminal-ids using its RECIPE.md.
Preserve my existing layout, panels and key bindings.
```

<details>
<summary>Install by hand</summary>

Copy `mods/terminal-ids/` into the app home's `mods/` directory (default `~/.config/herdr-app`, or `$HERDR_APP_HOME`). Back up an existing copy first. Write `mod.json` before `main.js` to prevent automatic docking. **Find terminal** is available from the command palette as soon as the mod is installed.

Both layout views are optional. Save the original settings before editing a personal layout. For a shipped layout, clone it first. This example switches from `main` to a new personal copy.

```sh
herdr-app do layout.clone '{"name":"main","as":"main-terminal-ids"}'
```

For the sidebar, replace only the `content` of the `agents` block.

```json
{ "mod": "terminal-ids", "props": { "role": "agents" } }
```

For headers, find the block with `content.tab` set to `"active"`. Replace only `content.pane.header.content` and preserve the other header settings. If you're adding a header, use this example for `content.pane.header`.

```json
{
  "content": { "mod": "terminal-ids", "props": { "role": "pane" } },
  "reveal": "always",
  "height": 30,
  "position": "top",
  "program_background": true
}
```

Set `content.pane.lone` to `true` if you want the header on a single pane. With `program_background` enabled, header text adjusts to the program's background color.

```sh
herdr-app check "${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/terminal-ids"
herdr-app status
```

</details>

## What it touches

The mod reads live terminal, pane, agent and space metadata. It writes to the clipboard only when you click an ID. The sidebar saves helper folds and fallback status ages in per-mod local storage. Sorting and sidebar width use Herdr's shared state. Search text stays in the open dialog. No network requests, external programs or agent hooks are needed.

IDs identify terminals. The mod cannot resume an agent conversation or open an exited terminal.

## Upgrade and uninstall

For an existing Terminal IDs installation, update the mod folder including `mod.json`. Existing `agents` and `pane` placements still work.

To migrate from Pane Info, replace `agents-address` with `terminal-ids` and set `props.role` to `"agents"`. Replace `pane-address` the same way with role `"pane"`. Keep unrelated props. Status ages start fresh after migration.

To uninstall, restore the original sidebar content, pane header and `lone` setting. Herdr 0.1.21's default layout uses `sheet-side` with `props.part` set to `"agents"` and the `sheet-pane` header. Remove old mod folders only after checking that no layout references them.

## Development

Run `node --test` for the search, keyboard, clipboard, header and sidebar regressions. Use `herdr-app check` on a copy of the mod for a headless load check. [RECIPE.md](RECIPE.md) covers the view roles and interactive checks.

## License and credits

Licensed under [Apache-2.0](LICENSE). See [NOTICE](NOTICE) for the Herdr code adapted by this mod and [THIRD-PARTY-NOTICES](THIRD-PARTY-NOTICES) for icon terms.
