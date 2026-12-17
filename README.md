# dsh-tui

[![build status](https://github.com/tomowang/dsh-tui/actions/workflows/ci.yml/badge.svg)](https://github.com/tomowang/dsh-tui/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/%40tomowang%2Fdsh-tui.svg)](https://www.npmjs.com/package/@tomowang/dsh-tui)
[![license](https://img.shields.io/npm/l/%40tomowang%2Fdsh-tui.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

An open-source terminal front door for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (`dsh`).

`@tomowang/dsh-tui` is an **out-of-tree mode bundle**: it stacks on `@deepseek-ai/dsh-base` just like the shipped `dsh-web-app` and `dsh-headless` bundles, driving the agent from your terminal instead of a browser. The package is both a Cordis plugin (terminal input and presentation) and a dsh bundle (`dsh.bundle.patch` in `package.json` points at [`cordis.patch.yml`](cordis.patch.yml)); model adapters, tools, session persistence, sandbox, and approval policies stay in `dsh-base` and remain patchable underneath.

![dsh-tui screencast](assets/screencast.gif)

## Install

Targets [DeepSeek Harness `0.3.0-rc.2`](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.3.0-rc.2) (compatible with `^0.3.0-rc.1`). Requires Node `^24.22.3 || >=26.13.1` and a `DEEPSEEK_API_KEY`.

```sh
# 1. Install the dsh launcher
npm install -g @deepseek-ai/dsh

# 2. Create the profile and install this bundle into it
#    (dsh reconciles the profile manifest's "dsh.profile.bundles" list
#    automatically for any dependency declaring dsh.bundle.patch)
dsh plugin --profile tui add @tomowang/dsh-tui

# 3. Run
dsh --profile tui
dsh --profile tui --resume <sessionId>           # reopen a persisted session
dsh --profile tui --resume                       # pick a past session from a list, newest first
dsh --profile tui --agent-preset <presetId>      # start a fresh session on a given preset
dsh --profile tui --dump-config                  # inspect the composed plugin tree
```

Any row `--dump-config` prints — model adapters, tools, sandbox policy, or this TUI's own config — can be overridden from the profile's `cordis.patch.yml` without modifying this package.

The bundle ships the five presets from the `0.3.0-rc.2` Web portal (`standard`, `chat`, `ptc`, `minimal`, `cordis`), vendored under [`presets/`](presets/):
- `--agent-preset <id>` applies to fresh sessions only (ignored with `--resume`, and a no-op with a startup notice when `dsh-agent-preset-registry` isn't mounted).
- `ptc` uses the dedicated PTC tool registry; `standard` and `ptc` include the upstream document tools (`document_*`) backed by the shared Office kit service.
- `--resume` with no id opens the same interactive session picker as bare `/resume`.

## Features

### Transcript & Rendering
- **Startup banner** — the heading identifies the running DeepSeek Harness version. The TUI package version appears separately, alongside HCOM when a DSH launcher provides `HCOM_VERSION` with `HCOM_LAUNCHED=1` and `HCOM_TOOL=dsh`. Narrow panes split the labels across rows.
- **Full-screen scrollable viewport** — runs in the terminal's alternate screen buffer with mouse wheel/trackpad and `PageUp`/`PageDown` scrolling, auto-following new output until you scroll up, and flattening the final screenful back into normal scrollback on exit.
- **Collapsed tool calls & Tool Cards (`Ctrl+O` / `/tools`)** — running tool calls appear as a live spinner line in the dock and settle into a single `✓`/`✖` transcript line; open Tool Cards for full, wrapped, scrollable diffs, reads, search matches, terminal output, and web results.
- **Compact reasoning display** — shows an animated `✦ thinking` indicator while streaming and a one-line `✦ think · …` summary once settled in the transcript; inspect full reasoning text in `/trajectory`.
- **Terminal Markdown** — styles headings, fenced/inline code, lists, blockquotes, rules, links (OSC 8), bold/italic/strikethrough, and column-aligned GFM tables (display-width aware for CJK and emoji); plain prose passes through untouched.
- **Lifecycle visibility** — surfaces system-prompt updates, tool-catalog deltas, compaction summaries, LLM retries, and goal mutations cleanly in the transcript and `/trajectory`.
- **Status bar, stats & titles** — live status bar (session id, active provider/model/effort, preset, run state, queue & event counts), auto-hiding stats line (turns/steps, LLM/tool time, TTFT, decode tok/s, cache hit %, billed tokens, context usage), right-aligned session title in the prompt border, and OSC 0 terminal tab title (`<title> — dsh-tui`).

### Models, Presets & Sessions
- **Live `/model` management** — switch the active model and reasoning effort mid-session (and persist as default), add/edit/delete custom LLM providers, discover endpoint models, clear stored API keys (`Ctrl+X`), and reorder catalog models (`K`/`J` or `Shift+↑`/`Shift+↓`).
- **Agent presets** — choose at startup via `--agent-preset` or switch before the first turn in `/presets`.
- **Session `/resume` & `/fork`** — resume by id or from the scrollable directory picker (newest first, using cached session titles); `/fork` branches the current session at its latest completed turn into a new persisted session.
- **Session `/rename` & `/copy-id`** — set an explicit title with `/rename <title>`, auto-generate a kebab-case slug from the conversation with bare `/rename`, or copy the session id to the clipboard via OSC 52 with `/copy-id`.
- **Manual compaction** — `/compact` summarizes and compacts session history on demand.

### Workflows & Safety
- **In-terminal approvals & questions** — tool calls parked on `ask` open inline above the prompt (`y`/`n`/Enter/`Ctrl+C`); `ask_user_question` and plan reviews support multi-select, scrollable details (`PgUp`/`PgDn`), free-text `"Other…"`, a `"Remember this decision"` toggle (`r`) for persistent approval intents, `Esc` to skip, and `Ctrl+C` to cancel.
- **OSC 9 desktop notifications** — emits a single OSC 9 notification when a wait for approval or user input begins (supported by Ghostty, Kitty, iTerm2; ignored cleanly by terminals without OSC 9).
- **Permission cycling** — `Shift+Tab` cycles `read-only` / `workspace-write` / `danger-full-access` / `custom`, displayed live beneath the composer.
- **Plan mode & Goal mode** — `/plan [message]` enters plan mode (`/plan off` leaves; submitted plans open in the review flow); `/goal <objective>` sets a long-running goal with a live dock strip and automatic continuation rounds (`/goal edit|pause|resume|clear`).
- **Docked subagent switcher** — when subagents are active, a Claude Code-style strip docks below the composer with independent navigation dots (`●`/`○`), per-child activity spinners, and a sliding window (`‹N`/`N›` beyond 4 children); press `←`/`→` on an empty prompt to switch transcripts and `Esc` to return to `main`.

### Inspectors & Input Productivity
- **Session inspectors** — `/trajectory` (turn/step ledger with substring filter `/` and scrollable per-kind detail tabs), `/context` (context-window bar chart), `/plugins` (Cordis plugin tree & fiber states), `/jobs` (session background jobs, `r` refreshes), and `/mcp` (managed MCP servers & tool counts, `r` refreshes). Every overlay degrades to a notice if its backing service isn't mounted.
- **Fuzzy slash & `@`-mention completion** — `/` matches commands by prefix or fuzzy subsequence (e.g. `/cpt` → `/compact`); `@` opens a fuzzy dropdown of repo files (`git ls-files` or a bounded walk) and installed plugins (`@plugin:` filters to plugins only).
- **Local `!` shell mode** — typing `!` on an empty prompt runs a local shell command outside the agent loop, streaming bounded output into the transcript with `Ctrl+C` cancellation and automatic cleanup on session exit.
- **Readline editing & persisted history** — multi-line drafts, kill/yank word & line ops, bracketed paste in overlay fields, cross-session prompt history in `$DSH_HOME/dsh-tui/history.jsonl`, and a silent best-effort startup update check.

## Terminal commands

| Input | Effect |
|---|---|
| any text | follow-up while idle, steering while a turn runs |
| `/help` | show available commands and keyboard shortcuts |
| `/model` | switch active model/reasoning effort live and manage custom LLM providers |
| `/presets` | view and switch agent presets (before the session's first turn) |
| `/trajectory` | browse the turn/step event ledger with filtering and a scrollable detail inspector |
| `/tools` | browse and expand/collapse tool cards (`Ctrl+O`) |
| `/context` | show context-window usage as a bar-chart breakdown |
| `/plugins` | show the loaded Cordis plugin tree and fiber states |
| `/jobs` | show background jobs for the current session (`r` refreshes) |
| `/mcp` | show managed MCP servers, status, and tool counts (`r` refreshes) |
| `/plan [message]` | enter plan mode, optionally steering `message` as the first step under it |
| `/plan off` | leave plan mode |
| `/goal [objective]` | set a long-running goal, or show the current goal when omitted |
| `/goal edit <objective>` / `pause` / `resume` / `clear` | reword, pause, resume, or clear the current goal |
| `/compact` | summarize and compact session history |
| `/rename [title]` | set an explicit session title, or generate a kebab-case slug when omitted |
| `/resume [sessionId]` | switch to a persisted session by id, or open the directory picker when omitted |
| `/copy-id` | copy the current session id to the clipboard (OSC 52) and echo it in the notice line |
| `/fork` | branch the current session at its latest completed turn and switch to the fork |
| `/clear` | flush the current session and start a new one |
| `/exit`, `/quit` | cancel, wait for idle, flush the session, and exit |

## Keyboard shortcuts

### Prompt & global

| Key | Effect |
|---|---|
| mouse wheel/trackpad, `PageUp`/`PageDown` | scroll the transcript; auto-follows new output again once back at the bottom |
| `Ctrl+C` | cancel a running turn, `!` shell command, or active approval/question; press twice within 2s on an idle empty prompt to exit |
| `Ctrl+D` | forward-delete; press twice within 2s on an idle empty prompt to exit |
| `Shift+Tab` | cycle the permission preset (`read-only` / `workspace-write` / `danger-full-access` / `custom`) |
| `Ctrl+O` | open the Tool Cards overlay |
| `!` (empty prompt) | enter local shell mode (`Enter` runs, `Ctrl+C` cancels, `Esc`/backspace-on-empty exits) |
| `@` | open file/plugin mention autocomplete (`@plugin:` for plugins only; `↑`/`↓` move, `Tab`/`Enter` insert, `Esc` dismiss) |
| `←`/`→` (empty prompt) | cycle the docked subagent switcher (`main` and subagent children) when visible |
| `Esc` (empty prompt, viewing subagent) | return to the main transcript |
| `Tab` | autocomplete the highlighted `/command` or `@mention` |
| `↑`/`↓`, `Ctrl+P`/`Ctrl+N` | recall prompt history or move across lines in a multi-line draft |
| `Shift+Enter`, `Alt+Enter`, `\` + `Enter` | insert a newline instead of submitting |
| `Home`/`Ctrl+A`, `End`/`Ctrl+E`, `Ctrl+B`/`Ctrl+F`, arrows | readline-style character and line motion |
| `Alt+Left`/`Alt+Right`, `Ctrl+Left`/`Ctrl+Right` | move by word |
| `Ctrl+K`/`Ctrl+U`, `Ctrl+W`/`Alt+Backspace`, `Alt+D` | kill to line end/start, kill word back/forward |

### Overlays

| Overlay | Keys |
|---|---|
| `/model` | `↑`/`↓`/`PgUp`/`PgDn` navigate, `s` pick active model & reasoning effort, `Enter` edit provider, `a` add, `d` delete (twice to confirm), `Ctrl+X` clear API key in form, `K`/`J` (or `Shift+↑`/`↓`) reorder models, `x` remove model, `g` discover models, `Esc` back/close |
| `/trajectory` | `↑`/`↓` select row, `Tab`/`Shift+Tab` switch detail tab, `PgUp`/`PgDn`/`Home`/`End` scroll detail pane, `c` collapse turn, `/` filter, `Esc` close |
| `/tools` (`Ctrl+O`) | `↑`/`↓` (`Ctrl+P`/`Ctrl+N`) select card, `Enter`/`Space` expand/collapse, `PgUp`/`PgDn`/`Home`/`End` scroll card, `Esc`/`q`/`Ctrl+O` close |
| `/resume` | `↑`/`↓`/`PgUp`/`PgDn`/`Home`/`End` select session, `Enter` resume, `Esc`/`q` close |
| `/jobs`, `/mcp`, `/plugins` | `↑`/`↓`/`PgUp`/`PgDn` scroll, `r` refresh (`/jobs`, `/mcp`), `Esc`/`q` close |
| Approvals & questions | Approvals: `y` allow once, `n`/`Esc` reject, `↑`/`↓` + `Enter`, `Ctrl+C` cancel turn. Questions: `↑`/`↓` move, `Space` toggle (multi-select), `r` remember (approval intents), `PgUp`/`PgDn`/`Home`/`End` scroll detail, `Enter` submit, `Esc` skip, `Ctrl+C` cancel turn |

## How it works

- **Log-first rendering** — replays `agent.session.snapshotEvents()` on startup and follows live `session/event` emissions through the same formatter, so `--resume` matches live sessions identically.
- **Inbox routing** — submits via `agent.followup()` while idle and `agent.steer()` while a turn is running; `Ctrl+C` cancels the active turn.
- **Two-plugin split** — `tui-startup` parses app-specific flags via `dsh-cmdline` and provides them as a Cordis service read by `tui` via `cordis.patch.yml`, mirroring `dsh-headless`.
- **Strict TTY requirement** — both stdin and stdout must be real TTYs; pipes and CI should keep using `dsh --profile headless`.

## Develop

```sh
pnpm install
pnpm run build        # tsc → lib/
pnpm run typecheck
pnpm run lint
pnpm run test
```

To test a local checkout inside a `dsh` profile, point the profile at this directory (`dsh plugin --profile tui add /path/to/dsh-tui`) and rebuild before each run — profiles load the compiled `lib/` under plain Node.

### Releasing

`CHANGELOG.md` and GitHub Release notes are generated from Conventional Commits via [git-cliff](https://git-cliff.org/). To cut a release: bump `version` in `package.json`, run `pnpm run changelog`, commit as `chore(release): vX.Y.Z`, then `git tag vX.Y.Z && git push && git push --tags`. Pushing the tag triggers CI to build, create the GitHub Release, and publish to npm. See [AGENTS.md](AGENTS.md#releasing) for the full flow.

## License

[MIT](LICENSE)
