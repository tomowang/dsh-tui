# dsh-tui color palette

A DeepSeek-branded terminal palette, chosen to fix low-contrast "faint" text
and give the TUI a coherent, on-brand look. Defined once in
[`src/tui/theme.ts`](src/tui/theme.ts) and shared by every `pi-tui` component
and all raw-ANSI formatters ([`src/render.ts`](src/render.ts),
[`src/markdown.ts`](src/markdown.ts),
[`src/tui/bannerText.ts`](src/tui/bannerText.ts)).

## Why not ANSI "dim" / 16-color names

Before this palette, muted text relied on SGR `2` ("faint") and accents used
basic 16-color names (`red`, `yellow`, `cyan`, `gray`). Both depend heavily on
the terminal emulator's color scheme — some terminals lower alpha on the
existing foreground color, producing barely-legible gray-on-gray. Every token
below is a fixed 24-bit hex value rendered through `fg(hex)` (`ESC[38;2;r;g;bm`)
instead, so text looks consistent across terminals.

## Token table

| Token | Name | Hex | Purpose |
| :--- | :--- | :--- | :--- |
| `primary` | DeepSeek Blue | `#4F6BFE` | Brand banner/ASCII, active prompt-input border, Markdown links & H1, `/trajectory` `USER` tag |
| `secondary` | Electric Cyan | `#38BDF8` | Overlay section headers, question prompts, meter fills, inline code & H2 |
| `accent` | Slate Indigo | `#818CF8` | Active-model badge in the status bar, running job/MCP status |
| `reasoning` | Thought Violet | `#A855F7` | Live `✦ thinking` indicator, settled `✦ think · …` summary, `/trajectory` reasoning Preview & `ASSISTANT` tag |
| `success` | Mint Emerald | `#34D399` | Approve choice, active plugin/MCP row, active subagent dot, workspace-write permission, diff additions |
| `warning` | Amber Sun | `#FBBF24` | Shell-mode border/marker, approval-request prompt, paused goal, `/trajectory` `TOOL` tag, update hint |
| `error` | Coral Red | `#F87171` | Errors, reject choice, failed plugin/job/MCP row, danger-full-access permission, diff removals |
| `info` | (= `primary`) | `#4F6BFE` | Read-only permission indicator |
| `muted` | Slate Gray | `#94A3B8` | Hints, footers, timestamps, collapsed context lines, secondary metadata |

`info` is a semantic alias of `primary`, not a separate hue — DeepSeek's own
guide uses primary blue for informational UI, so there is no reason to
introduce a tenth color for it.

## What's deliberately not here

The source palette this table is drawn from also specifies panel-background
tokens (`bg-dark`, `surface`, `surface-alt`, `border-dim`). Even though the TUI
runs full-screen in the alternate screen buffer (`TuiAltScreen`), it deliberately
leaves the terminal's own background and default foreground untouched so it
blends cleanly with both dark and custom terminal themes without fighting user
color profiles.

## One palette across transcript and live UI

Every surface — settled transcript rows (`src/render.ts`, `src/markdown.ts`),
the startup banner (`src/tui/bannerText.ts`), the live dock rows
(`src/tui/liveText.ts`, `src/tui/CustomEditor.ts`), and every overlay under
`src/tui/` — emits 24-bit truecolor SGR sequences through the shared `fg()`
helper and `theme.*` tokens in [`src/tui/theme.ts`](src/tui/theme.ts) (plus
[`src/tui/piTheme.ts`](src/tui/piTheme.ts) for `pi-tui`'s `Editor` theme), so
replayed history, live streaming output, and overlays never drift apart.
