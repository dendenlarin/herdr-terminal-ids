# Terminal IDs

Use one Herdr mod to look up live terminals and copy their full addresses. The command palette opens **Find terminal**. Optional layout views add IDs to the agents sidebar and pane headers.

![Terminal IDs](preview.png)

## Install or update

1. Read the installed Herdr app guide in `$HERDR_APP_HOME/AGENTS.md` or `~/.config/herdr-app/AGENTS.md` and check the active layout. This recipe targets Herdr 0.1.21.
2. Back up any existing `mods/terminal-ids/` and the personal layout you will edit. Copy this repository's `mods/terminal-ids/` into the app home's `mods/` directory. Write `mod.json` first so Herdr sees `"place": "none"` before `main.js`. Include all JavaScript files and SVGs.
3. For search alone, stop changing files here and proceed to verification. The palette reads the manifest. No `keys.json` edit, background process, hook or layout slot is needed.
4. For the sidebar and headers, use a personal layout. Clone a shipped layout before editing its structure. For example, `herdr-app do layout.clone '{"name":"main","as":"main-terminal-ids"}'` creates and switches to a copy of `main`. Keep unrelated content, panels, options, sizing and styles.
5. Apply the placements below. Existing `terminal-ids` placements need no edits on upgrade.

### Agents sidebar

In the block whose `id` is `agents`, change only its `content`. In the standard layout this replaces the agents part of `sheet-side` and leaves the spaces list alone.

```json
{ "mod": "terminal-ids", "props": { "role": "agents" } }
```

### Pane headers

In the block whose `content.tab` is `"active"`, set `content.pane.header.content` to the mod with role `"pane"`. Keep the rest of the header's settings. When adding a header, this is a complete `content.pane.header` example.

```json
{
  "content": { "mod": "terminal-ids", "props": { "role": "pane" } },
  "height": 30,
  "position": "top",
  "reveal": "always",
  "program_background": true
}
```

Set `content.pane.lone` to `true` to show the header on a lone pane. Keep an existing preference when upgrading.

## How the views work

### Find terminal

- The manifest contributes **Find terminal** with `mod.open` and `{"name":"terminal-ids"}`. The 560px dialog uses `role: "find"`. The entry point also accepts an overlay ID alone. The agents sort popup uses `role: "agents"` and `sortMenu: true`, so it never opens the finder.
- A focused search field filters live `terminals()` by full address, local ID, terminal or pane name, title, program, space and tab. Pane and tab lookups use full machine-qualified identifiers. A query like `t7` puts local `t7` first, then remote IDs ending in `/t7`. Exact labels precede prefixes and substrings.
- The scrolling list shows up to seven 44px rows with a title, context, a copyable ID and a **Peek** hint for background terminals. ↑ and ↓ wrap and reveal the selection. Esc dismisses the dialog.
- Enter or a row click rechecks the exact address against live terminals and resolves the current pane. The dialog closes before `pane.focus {pane}` or `terminal.peek {terminal}`. A stale address never selects another result by index.
- Clicking an address anywhere stops propagation, copies the full string with `cx.write_to_clipboard` and shows **Address copied** for 1.6 seconds. It keeps the current pane and dialog. Clipping is from the left so the ID suffix remains visible. Hover shows the full address.

### Pane header

- The program icon, pane name or program title, folder and ID sit on the left. A Git branch follows at widths of 500 logical pixels or more. The path uses `~` for the home directory. A mod pane has no terminal ID.
- The header reserves space for split right, split down, zoom or unzoom, and close. These controls appear on hover without pushing the address sideways. Clicking the header itself focuses that pane.
- When Herdr supplies a `program_background` color, the header leaves the fill visible and picks contrasting text and status marks. Otherwise it uses the theme background.

### Agents and helpers

- Each 44px agent row shows the space and ID above the task label, age, status and hover pin. A single agent keeps a named tab. For multiple agents in a tab, pane names and individual task titles take priority. Duplicate labels include the full address.
- Helper rows are 40px high and show their names, IDs, tree lines and status. A click rechecks the terminal and focuses its pane or peeks at it. Kept helpers stay nested in the wide sidebar. Pinned ones also retain a top-level row.
- The Helpers option from `layoutOptions()` supplies the default. Clicking the chevron or program icon records the choice under the parent's full address in `localStorage["helpers.folded"]`. A blocked descendant forces the tree open while its group is visible. A helper error counts as blocked. The group shows `!` even when folded. Clearing the request restores the previous choice.
- Priority ranks blocked, done, working and idle in that order. A helper can raise a parent's priority for blocked or working. Done belongs to the helper's own row. Ties use the most recent status change and then the agent sequence. Grouped mode follows space order. Pins come first in both modes. `setAgentOrder` publishes the top-level order for agent navigation.
- Below 160px the rail shows numbered rows and compact status marks for every agent with a pane. Its `»` button restores the saved width or 268px. Sorting and rail preferences use shared `agents.sort`, `sidebar.width` and `sidebar.collapsed`.
- Status age comes from `agents().since` or the per-mod `changed` record. The fallback treats done and idle as one state and refreshes visible ages every 30 seconds. Old records for missing agents and their helper preferences expire together.

## Files and dependencies

- `mod.json` declares placement, the dialog and the palette command. `main.js` dispatches to `find.js`, `agents.js` or `pane.js`. `terminal.js` shares the clipboard and live terminal actions.
- The mod bundles the split, zoom and close icons and references shipped `workspace-chrome` icons for search, branch, status, sorting, folds and pins. See NOTICE and THIRD-PARTY-NOTICES.
- The mod uses Herdr's live metadata and built-in commands. It does not read scrollback, run external programs, contact a network service or persist search text.

## Verify

1. Run `node --test` in the repository. Run `herdr-app check "${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/terminal-ids"` on the installed copy and inspect `herdr-app status` for errors. The load check covers initial rendering only.
2. Open **Find terminal** from the palette. Search for a local ID shared with a remote terminal, then the full remote address. Click the ID and check the clipboard, then press Enter to focus the intended pane. Try a background helper and confirm **Peek** opens.
3. Hover the header of a renamed pane with a long address. Check the ID stays beside the path and the branch follows it on wider panes. Check split, zoom and close controls visually.
4. In a tab with two agents, verify that each row has its own label. Try both sorts, pins, navigation and the narrow rail. Fold helpers and reopen the sidebar. A blocked descendant should be visible in an open group and mark a folded group. After the request clears, check that the original fold returns.

## Migrate or remove

For older Pane Info installations, replace `agents-address` and `pane-address` with `terminal-ids` using their respective roles. Preserve other props and layout fields. Per-mod status ages start fresh after migration.

To remove the mod, restore the saved sidebar content, header and `lone` value. Remove the mod folder only when no layout uses it. Its command palette entry goes away with the manifest.
