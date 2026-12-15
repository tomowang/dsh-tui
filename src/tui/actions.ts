/**
 * Callback surface the TUI's interactive components (the prompt editor,
 * every overlay) call into; implemented once in `src/index.ts`, where each
 * method closes over the live `Agent`/`TuiStore`/services. Framework-free so
 * it can be shared by `commands.ts`, the prompt editor, and every overlay
 * without any of them depending on pi-tui.
 * @module @tomowang/dsh-tui/tui/actions
 */

import type { GoalCommand } from './commands.js'
import type { ProviderDraft, ProviderRow } from './modelProfile/types.js'
import type { QuestionAnswer } from './interaction/types.js'

export interface TuiActions {
  /** Route free text to steering (running) or follow-up (idle). */
  send(text: string): void
  /** Run one local shell command (not sent to the agent) and print its output to the transcript. */
  runShell(command: string): void
  /** Cancel the in-flight local shell command, if any. */
  cancelShell(): void
  /** Cancel the active turn. */
  cancel(): void
  /** Flush and exit. */
  shutdown(): void
  /** Publish the `/help` command list and key shortcuts as the live-region notice. */
  help(): void
  /** Persist one newly submitted history line for cross-session up/down-arrow recall (best-effort append to `$DSH_HOME/dsh-tui/history.jsonl`). */
  recordHistory(line: string): void
  /** Flush the current session, then start a brand-new one in a fresh screen. */
  clear(): void
  /** Switch to the next permission preset (read-only/workspace-write/full-access), wrapping around. */
  cyclePermission(): void
  /** Manually trigger session-history compaction via `ctx.compaction`. */
  compact(): void
  /** Enter plan mode (optionally steering `rawInput` as its first message), or `off` to leave it, via `ctx.planMode`. */
  plan(rawInput: string): void
  /** Run one parsed `/goal` command (show/create/edit/pause/resume/clear) via `ctx.goals`. */
  goal(command: GoalCommand): void
  /** Rename the session's title via `ctx.sessionTitle`, pinning it against automatic regeneration. Empty/whitespace-only text shows a usage notice instead. */
  rename(title: string): void
  /** `/resume <id>` flushes the current session and attaches the persisted one in a fresh screen (a resume failure falls back to a brand-new session with a notice); bare `/resume` opens the session picker instead. */
  resume(sessionId: string): void
  /** Branch the current session at its latest completed turn into a new session and switch to it. */
  fork(): void
  /** Copy the current session id to the clipboard via OSC 52 and echo it in the notice line. */
  copySessionId(): void
  /** Start (or no-op if already loaded/loading) the background load backing the `@`-mention dropdown. */
  ensureFileIndex(): void

  /** Open the `/model` provider-profile overlay and start loading providers. */
  openModelProfile(): void
  /** Close the `/model` overlay, discarding any in-progress edit. */
  closeModelProfile(): void
  /** Return from the add/edit form to the provider list without saving. */
  backToProviderList(): void
  /** Move the provider list's selection cursor. */
  selectProvider(index: number): void
  /** Open a blank draft for a new custom provider. */
  createProvider(): void
  /** Open an existing provider's stored profile for editing. */
  editProvider(route: string): void
  /** Persist a draft via `ctx.settings`/`ctx.credentials`, then reload the list. */
  saveProvider(draft: ProviderDraft): void
  /** Remove a provider's settings section and credential. */
  deleteProvider(row: ProviderRow): void
  /** Probe a draft's endpoint via `ctx.llm.discoverModels`. */
  discoverModelsForDraft(draft: ProviderDraft): void
  /** Drop a stale `/model` overlay error when switching between the form and its models editor. */
  clearModelProfileError(): void
  /**
   * Open the `s` model picker over a provider's catalog, starting on the
   * currently active model (when the provider is the active one). No-ops with
   * a notice for a provider whose catalog is empty.
   */
  openModelPicker(route: string): void
  /** Move the model picker's selection cursor. */
  selectModel(index: number): void
  /** Return from the model picker to the provider list without changing the selection. */
  closeModelPicker(): void
  /** Pick `{provider, model}` from the catalog — opens the reasoning-effort picker when the model exposes selectable efforts, otherwise applies immediately. */
  setActiveModel(provider: string, model: string): void
  /** Move the reasoning-effort picker's cursor (`0` = Default, `1..N` = efforts). */
  selectEffort(index: number): void
  /** Return from the reasoning-effort picker to the model picker without changing the selection. */
  closeEffortPicker(): void
  /** Apply `{provider, model, reasoningEffort}` to the live session and persist as default. */
  applyModelSelection(provider: string, model: string, reasoningEffort: string | undefined): void

  /** Open the `/trajectory` ledger overlay. */
  openTrajectory(): void
  /** Close the `/trajectory` overlay. */
  closeTrajectory(): void

  /** Open the Tool Cards inspector, where individual cards can expand/collapse. */
  openToolCards(): void
  /** Close the Tool Cards inspector. */
  closeToolCards(): void

  /** Open the `/context` usage overlay. */
  openContext(): void
  /** Close the `/context` overlay. */
  closeContext(): void

  /** Open the `/plugins` loaded-plugin-tree overlay. */
  openPlugins(): void
  /** Close the `/plugins` overlay. */
  closePlugins(): void

  /** Open (or refresh) the `/jobs` background-jobs overlay. */
  openJobs(): void
  /** Close the `/jobs` overlay. */
  closeJobs(): void

  /** Open (or refresh) the `/mcp` MCP servers overlay. */
  openMcp(): void
  /** Close the `/mcp` overlay. */
  closeMcp(): void

  /** Open the `/presets` agent-preset overlay and start loading the roster. */
  openAgentPresets(): void
  /** Close the `/presets` overlay. */
  closeAgentPresets(): void
  /** Move the `/presets` list's selection cursor. */
  selectAgentPresetRow(index: number): void
  /** Apply a different agent preset to the current (blank) session. */
  applyAgentPreset(id: string): void

  /** Move the docked agents-strip switcher by one position (main, then each subagent child latest-spawned first, wrapping around), opening/closing the agent-detail view as needed. `1` moves forward, `-1` moves back. A no-op while the session has spawned no subagent children. */
  cycleAgentsStrip(direction: 1 | -1): void
  /** Close the open agent-detail view, returning to the main transcript. */
  closeAgentDetail(): void

  /** Open the `/resume` session picker and start loading this cwd's past sessions. */
  openResume(): void
  /** Close the `/resume` picker without resuming anything. */
  closeResume(): void
  /** Move the `/resume` picker's list cursor. */
  selectResumeRow(index: number): void
  /** Resume the picker's selected session — same effect as `resume(id)`, closing the picker first. */
  applyResume(id: string): void

  /** Answer the pending in-terminal tool-approval prompt. */
  answerApproval(outcome: 'allowed-once' | 'rejected'): void
  /** Answer the pending in-terminal question prompt. */
  answerQuestion(answer: QuestionAnswer): void
}
