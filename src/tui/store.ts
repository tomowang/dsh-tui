/**
 * Plain, dependency-free projection of Cordis/session events into a single
 * immutable snapshot that React components read through
 * `useSyncExternalStore`. Owns the seq-dedupe boundary between replayed and
 * live session events so that invariant lives in one place, testable without
 * Ink or Cordis.
 * @module @tomowang/dsh-tui/tui/store
 */

import type { AgentStatus, AssistantStreamFrame } from '@deepseek-ai/dsh-agent'
import type { GoalProjection } from '@deepseek-ai/dsh-goal'
import { BlockAssembler } from '@deepseek-ai/dsh-llm'
import type { ToolCallId } from '@deepseek-ai/dsh-llm'
import type { SessionEvent, UserMessage } from '@deepseek-ai/dsh-session'
import type { SessionStatsProjection } from '@deepseek-ai/dsh-session-stats'
import type { ContextBreakdownProjection, ContextPressureProjection, TokenUsageProjection } from '@deepseek-ai/dsh-token-meter'
import type { DiscoveredModel, ProviderDraft, ProviderRow, ReasoningEffortOption } from './modelProfile/types.js'
import type { PluginRow } from './plugins/types.js'
import type { JobRow } from './jobs/types.js'
import type { McpServerRow } from './mcp/types.js'
import type { AgentPresetRow } from './agentPresets/types.js'
import type { SubagentRow } from './agents/types.js'
import type { SessionResumeRow } from './resume/types.js'
import type { ApprovalPromptState, QuestionPromptState } from './interaction/types.js'
import { reasoningOf, textOf } from '../render.js'
import { sanitizeDeep, sanitizeTerminalText, sanitizeTitle } from '../sanitize.js'

/** Which pane of the `/model` overlay is showing. */
export type ModelProfileView = 'list' | 'form' | 'picker' | 'effort'

/** The active model selection (live session + default), rendered in the status bar and `/model` overlay. */
export interface ActiveModelSelection {
  readonly provider: string
  readonly model: string
  readonly reasoningEffort?: string
}

/** Set while the `s` model picker is open over one provider's catalog. */
export interface ModelPickerState {
  /** Provider route whose catalog is being picked from. */
  readonly route: string
  /** Highlighted catalog index. */
  readonly selected: number
}

/** Set while the reasoning-effort picker is open for one chosen `{route, model}`. */
export interface EffortPickerState {
  readonly route: string
  readonly model: string
  /** Adapter's selectable efforts; index 0 in the UI is "Default" (omits effort). */
  readonly efforts: readonly ReasoningEffortOption[]
  /** Adapter's default effort id, shown beside "Default" when known. */
  readonly defaultEffort: string | undefined
  /** Highlighted row index: `0` = Default, `1..efforts.length` = `efforts[i - 1]`. */
  readonly selected: number
}

/** Overlay-owned state for the `/model` provider-profile screen. */
export interface ModelProfileOverlayState {
  readonly view: ModelProfileView
  /** Joined provider directory; `undefined` until the first load settles. */
  readonly providers: readonly ProviderRow[] | undefined
  readonly selected: number
  readonly draft: ProviderDraft | undefined
  /** Bumped on every `editProvider`/`createProvider` so the form remounts with fresh local state. */
  readonly formKey: number
  readonly discovered: readonly DiscoveredModel[] | undefined
  readonly busy: boolean
  readonly error: string | undefined
  /** The active selection; `undefined` until the first load settles. */
  readonly activeModel: ActiveModelSelection | undefined
  /** Set while the `s` model picker is open; `undefined` for the list and form panes. */
  readonly picker: ModelPickerState | undefined
  /** Set while the reasoning-effort picker is open after picking a reasoning-capable model. */
  readonly effortPicker: EffortPickerState | undefined
}

/** Overlay-owned state for the `/presets` agent-preset screen. */
export interface AgentPresetsOverlayState {
  /** Joined preset roster; empty while the first load is still in flight (see `busy`). */
  readonly rows: readonly AgentPresetRow[]
  readonly selected: number
  /** The session's currently resolved preset id, or `undefined` without a mounted service. */
  readonly current: string | undefined
  /** Whether the session has run no turn yet — the only state a preset switch is accepted in. */
  readonly blank: boolean
  readonly busy: boolean
  readonly error: string | undefined
}

/** Overlay-owned state for the `/resume` session picker. */
export interface ResumeOverlayState {
  /** Joined past-session listing for the current cwd, newest first; empty while the first load is still in flight (see `busy`). */
  readonly rows: readonly SessionResumeRow[]
  readonly selected: number
  readonly busy: boolean
  readonly error: string | undefined
}

/**
 * One subagent child's own read-only transcript, opened from the docked
 * agents-strip switcher (see `buildAgentsStripText`/`cycleAgentsStrip`),
 * mirroring Claude Code CLI's subagent-focus view. Deliberately NOT part of
 * `Overlay` — unlike a `showOverlay` panel, viewing a child swaps only the
 * primary scroll region's content (see `TranscriptArea` in `TuiApp`); the
 * composer, agents strip, and status rows stay live underneath so the
 * reader can switch to another child, or back to main, without backing out
 * first. `live: true` means `events` is still receiving further entries as
 * the child runs (see `subscribeAgentDetail`/`appendViewingChildEvent`);
 * `false` means it's a fixed snapshot of an already-finished child.
 */
export interface ViewingChildState {
  /** The subagent child's session id. */
  readonly childId: string
  /** Display label carried over from the agents-strip roster. */
  readonly label: string
  /** The child's own session log so far. */
  readonly events: readonly SessionEvent[]
  readonly live: boolean
  readonly busy: boolean
  readonly error: string | undefined
}

/** Overlay-owned state for the `/resume` session picker. */
export interface ResumeOverlayState {
  /** Joined past-session listing for the current cwd, newest first; empty while the first load is still in flight (see `busy`). */
  readonly rows: readonly SessionResumeRow[]
  readonly selected: number
  readonly busy: boolean
  readonly error: string | undefined
}

/**
 * Full-screen overlay replacing the live region's normal controls — except
 * `'approval'`, which `TuiApp` renders inline in the dock (a live-region row
 * with focus, not a `showOverlay` panel) since it's the highest-frequency
 * interruption and doesn't need to hide the transcript to be answered.
 */
export type Overlay =
  | { readonly kind: 'none' }
  | { readonly kind: 'modelProfile'; readonly modelProfile: ModelProfileOverlayState }
  | { readonly kind: 'trajectory' }
  | { readonly kind: 'toolCards' }
  | { readonly kind: 'context' }
  | { readonly kind: 'plugins'; readonly rows: readonly PluginRow[] }
  | { readonly kind: 'jobs'; readonly rows: readonly JobRow[] }
  | { readonly kind: 'mcp'; readonly rows: readonly McpServerRow[] }
  | { readonly kind: 'agentPresets'; readonly agentPresets: AgentPresetsOverlayState }
  | { readonly kind: 'resume'; readonly resume: ResumeOverlayState }
  | { readonly kind: 'approval'; readonly approval: ApprovalPromptState }
  | { readonly kind: 'userQuestion'; readonly userQuestion: QuestionPromptState }

/** Whole-log figures for the status bar's stats line; each side is `undefined` without its projection unit mounted. */
export interface StatsSnapshot {
  readonly sessionStats: SessionStatsProjection | undefined
  readonly tokenUsage: TokenUsageProjection | undefined
  readonly contextPressure: ContextPressureProjection | undefined
  readonly contextBreakdown: ContextBreakdownProjection | undefined
}

const EMPTY_STATS: StatsSnapshot = {
  sessionStats: undefined,
  tokenUsage: undefined,
  contextPressure: undefined,
  contextBreakdown: undefined,
}

/** The session's current permission preset, folded from `ctx.permissionPresets`. */
export interface PermissionState {
  /** The effective preset name, or `'custom'` when the knobs match no table entry. */
  readonly current: string
  /** Every switchable preset name, in table declaration order. */
  readonly names: readonly string[]
}

/** The session's current agent preset, folded from `ctx.agentPresets`. */
export interface PresetState {
  /** Display label of the resolved preset, or `undefined` when the deployment composes none. */
  readonly current: string | undefined
  /** Whether the session has run no turn yet — the only state a preset switch is accepted in. */
  readonly blank: boolean
}

/** The currently-generating step's accumulated text, folded live from `agent/assistant-stream` frames. */
export interface StreamingState {
  readonly turn: number
  readonly step: number
  readonly text: string
  /** Accumulated reasoning/thinking text, distinct from `text`; empty when the step has none. */
  readonly reasoningText: string
}

/** One tool call sent but with no `tool/result` yet, for the live region's spinner row; collapses into the transcript's one-line summary once its result lands. */
export interface PendingToolCall {
  readonly callId: ToolCallId
  readonly name: string
  readonly arguments: string
}

/** Max characters buffered per local `!` shell-escape run before truncating further output. */
export const MAX_SHELL_OUTPUT_CHARS = 64 * 1024

/** The in-flight local shell-escape run (`!` prompt-mode), mirroring `StreamingState`'s live-region role. */
export interface ShellRunState {
  readonly id: number
  readonly command: string
  readonly output: string
  readonly truncated?: boolean
}

/** One settled local shell-escape run, ordered into the permanent transcript after every event observed by the time it finished. */
export interface ShellRunRecord {
  readonly id: number
  readonly command: string
  readonly output: string
  readonly exitCode: number | null
  /** The store's `lastSeq` at completion — sorts this record after every event seen so far and before any observed later. */
  readonly afterSeq: number
}

/** One immutable snapshot of everything the TUI renders. */
export interface TuiState {
  /** Session log so far, in append order. */
  readonly events: readonly SessionEvent[]
  /** Highest `seq` that was seeded from replay rather than observed live. */
  readonly replayThrough: number
  /** Current agent lifecycle state. */
  readonly status: AgentStatus
  /** Messages currently pending in the agent's inbox. */
  readonly queued: readonly UserMessage[]
  /** Transient one-line notice (e.g. `/status`), cleared on the next input. */
  readonly notice: string | undefined
  /** Active full-screen overlay, if any, replacing the prompt/status live region. */
  readonly overlay: Overlay
  /** Current permission preset, or `undefined` when `ctx.permissionPresets` isn't composed in this profile. */
  readonly permission: PermissionState | undefined
  /** The session's current goal (the 'goal' session projection: whole value, or `null` before the first create / after a clear tombstone), or `undefined` when the projection unit isn't composed in this profile. */
  readonly goal: GoalProjection | null | undefined
  /** The session's current title (the 'title' session projection: last-wins `session/title` text, or `null` before the first one lands), or `undefined` when `dsh-session-title` isn't composed in this profile. Drives the terminal window/tab title — see `TuiApp`'s `updateTerminalTitle`. */
  readonly title: string | null | undefined
  /** Whole-log stats-line figures, or `undefined` sides when `ctx.sessionProjections` isn't composed in this profile. */
  readonly stats: StatsSnapshot
  /** Current agent preset, or `undefined` when `ctx.agentPresets` isn't composed in this profile. */
  readonly preset: PresetState | undefined
  /** The live session's active model selection (updated on mid-session switches). */
  readonly activeModel: ActiveModelSelection | undefined
  /** The in-flight step's accumulated text, or `undefined` when nothing is currently streaming. */
  readonly streaming: StreamingState | undefined
  /** Tool calls sent but not yet resolved by a `tool/result`, in call order. */
  readonly pendingToolCalls: readonly PendingToolCall[]
  /** The in-flight local shell-escape run, or `undefined` when none is running. */
  readonly shellRun: ShellRunState | undefined
  /** Settled local shell-escape runs, in completion order, interleaved into the transcript via `afterSeq`. */
  readonly shellHistory: readonly ShellRunRecord[]
  /** Repo-relative file paths backing the `@`-mention dropdown; `undefined` until the first mention triggers a load. */
  readonly fileIndex: FileIndexState
  /** A newer npm-published version of this package, once the startup registry check (`src/updateCheck.ts`) resolves one; `undefined` while unchecked or already current. */
  readonly updateHint: string | undefined
  /** Live roster backing the docked agents-strip switcher (see `buildAgentsStripText`); empty when `ctx.subagents` isn't composed or the session has spawned no children yet. */
  readonly agentsStrip: readonly SubagentRow[]
  /** The subagent child whose own transcript currently fills the primary scroll region, or `undefined` while the main transcript is shown — see `ViewingChildState`. */
  readonly viewingChild: ViewingChildState | undefined
}

/** The `@`-mention dropdown's backing file list, loaded lazily on first use (see `ensureFileIndex` in `src/index.ts`). */
export interface FileIndexState {
  readonly candidates: readonly string[] | undefined
  readonly loading: boolean
}

const EMPTY_FILE_INDEX: FileIndexState = { candidates: undefined, loading: false }

const CLOSED_OVERLAY: Overlay = { kind: 'none' }

type Listener = () => void

/** Mutable projection; `getSnapshot`/`subscribe` satisfy `useSyncExternalStore`. */
export class TuiStore {
  private state: TuiState
  private readonly listeners = new Set<Listener>()
  private lastSeq: number
  /** Highest `seq` seen for the currently viewed subagent child, or `-1` when none/empty (since `seq` can start at `0`). */
  private lastViewingChildSeq = -1
  // Not part of TuiState: mid-stream assembly state for the in-flight step,
  // rebuilt fresh on every 'start' frame. Streaming no longer rides the
  // durable session log (`assistant/chunk` was removed from `SessionEvent`
  // in dsh-session 0.1.5-rc.2) — it's a process-local-only `agent/assistant-stream`
  // Cordis event now, keyed by `{attemptId, revision}` rather than `{turn, step}`
  // since a bare 'chunk' frame carries only the former.
  private streamingAssembler: BlockAssembler | undefined
  private currentStream: { attemptId: AssistantStreamFrame['attemptId']; revision: AssistantStreamFrame['revision']; turn: number; step: number } | undefined
  // Not part of TuiState either: a `tool/result` event carries no name/arguments
  // of its own (only `message.source.callId`), so a later `presentResult` needs
  // this O(1) lookup back to its `tool/call` rather than an O(n) history scan.
  private readonly toolCalls = new Map<ToolCallId, { name: string; arguments: string }>()
  // Backing map for `pendingToolCalls`: insertion-ordered so its `.values()`
  // snapshot lists calls in the order they were sent, same as `toolCalls`
  // above but pruned as each call's result lands.
  private readonly pendingToolCallsMap = new Map<ToolCallId, { name: string; arguments: string }>()

  constructor(initial: { events: readonly SessionEvent[] }) {
    const events = initial.events.map(event => sanitizeDeep(event))
    const lastSeq = events.at(-1)?.seq ?? 0
    this.lastSeq = lastSeq
    for (const event of events) {
      if (event.type === 'tool/call') {
        const call = { name: event.data.name, arguments: event.data.arguments }
        this.toolCalls.set(event.data.callId, call)
        this.pendingToolCallsMap.set(event.data.callId, call)
      } else if (event.type === 'tool/result') {
        this.pendingToolCallsMap.delete(event.data.message.source.callId)
      }
    }
    this.state = {
      events,
      replayThrough: lastSeq,
      status: 'idle',
      queued: [],
      notice: undefined,
      overlay: CLOSED_OVERLAY,
      permission: undefined,
      goal: undefined,
      title: undefined,
      stats: EMPTY_STATS,
      preset: undefined,
      activeModel: undefined,
      streaming: undefined,
      pendingToolCalls: this.pendingToolCallsSnapshot(),
      shellRun: undefined,
      shellHistory: [],
      fileIndex: EMPTY_FILE_INDEX,
      updateHint: undefined,
      agentsStrip: [],
      viewingChild: undefined,
    }
  }

  getSnapshot = (): TuiState => this.state

  /** The `tool/call` a later `tool/result` correlates with, by `callId`; `undefined` when its call was never seen (e.g. log truncation). */
  getToolCall = (callId: ToolCallId): { name: string; arguments: string } | undefined => this.toolCalls.get(callId)

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Append one live session event, ignoring anything already seeded/seen. */
  appendEvent(rawEvent: SessionEvent): void {
    if (rawEvent.seq <= this.lastSeq) return
    const event = sanitizeDeep(rawEvent)
    this.lastSeq = event.seq
    if (event.type === 'tool/call') {
      const call = { name: event.data.name, arguments: event.data.arguments }
      this.toolCalls.set(event.data.callId, call)
      this.pendingToolCallsMap.set(event.data.callId, call)
      this.set({ events: [...this.state.events, event], pendingToolCalls: this.pendingToolCallsSnapshot() })
      return
    }
    if (event.type === 'tool/result') {
      this.pendingToolCallsMap.delete(event.data.message.source.callId)
      this.set({ events: [...this.state.events, event], pendingToolCalls: this.pendingToolCallsSnapshot() })
      return
    }
    if (event.type === 'assistant/message') {
      this.streamingAssembler = undefined
      this.currentStream = undefined
      this.set({ events: [...this.state.events, event], streaming: undefined })
      return
    }
    this.set({ events: [...this.state.events, event] })
  }

  /** Snapshot `pendingToolCallsMap` into `TuiState`'s array shape, in call order. */
  private pendingToolCallsSnapshot(): PendingToolCall[] {
    return [...this.pendingToolCallsMap.entries()].map(([callId, call]) => ({ callId, ...call }))
  }

  /**
   * Fold one process-local `agent/assistant-stream` frame into the live region's
   * `streaming` text. `'start'` seeds a fresh assembler keyed by `{attemptId,
   * revision}` (the only fields every frame in the run shares — a bare `'chunk'`
   * frame carries no `{turn, step}` of its own); a `'chunk'` for a stale/unknown
   * attempt is dropped rather than guessed at. `'end'` clears `streaming`
   * defensively for an abandoned attempt with no committed message — the normal
   * committed case already cleared it via `appendEvent`'s `assistant/message` case,
   * which always lands before the paired `'end'` frame.
   */
  appendAssistantStreamFrame(frame: AssistantStreamFrame): void {
    if (frame.type === 'start') {
      this.streamingAssembler = new BlockAssembler()
      this.currentStream = { attemptId: frame.attemptId, revision: frame.revision, turn: frame.turn, step: frame.step }
      this.set({ streaming: undefined })
      return
    }
    if (frame.type === 'chunk') {
      if (this.currentStream === undefined || this.currentStream.attemptId !== frame.attemptId || this.currentStream.revision !== frame.revision) return
      const { turn, step } = this.currentStream
      this.streamingAssembler!.push(frame.chunk)
      const blocks = this.streamingAssembler!.blocks()
      const text = textOf(blocks)
      const reasoningText = reasoningOf(blocks)
      this.set({ streaming: text === '' && reasoningText === '' ? undefined : { turn, step, text, reasoningText } })
      return
    }
    if (this.currentStream?.attemptId === frame.attemptId && this.currentStream.revision === frame.revision) {
      this.streamingAssembler = undefined
      this.currentStream = undefined
      this.set({ streaming: undefined })
    }
  }

  setStatus(status: AgentStatus): void {
    if (status === this.state.status) return
    this.set({ status })
  }

  setQueued(queued: readonly UserMessage[]): void {
    this.set({ queued })
  }

  setNotice(notice: string | undefined): void {
    this.set({ notice: notice === undefined ? undefined : sanitizeTerminalText(notice) })
  }

  setPermission(permission: PermissionState | undefined): void {
    this.set({ permission })
  }

  /** Refresh the session's current goal from the 'goal' session projection; `undefined` when the projection unit isn't composed, `null` before the first create or after a clear. */
  setGoal(goal: GoalProjection | null | undefined): void {
    this.set({ goal: sanitizeDeep(goal) })
  }

  /** Refresh the session's current title from the 'title' session projection; `undefined` when `dsh-session-title` isn't composed, `null` before the first accepted title. */
  setTitle(title: string | null | undefined): void {
    this.set({ title: typeof title === 'string' ? sanitizeTitle(title) : title })
  }

  setStats(stats: StatsSnapshot): void {
    this.set({ stats })
  }

  setPreset(preset: PresetState | undefined): void {
    this.set({ preset })
  }

  private shellRunSeq = 0

  /** Begin one local shell-escape run; its output accumulates via `appendShellOutput` until `finishShellRun` settles it into the transcript. */
  startShellRun(command: string): number {
    const id = ++this.shellRunSeq
    this.set({ shellRun: { id, command, output: '' } })
    return id
  }

  /** Append one chunk of stdout/stderr to the in-flight run; a no-op once it's settled, superseded, or truncated at `MAX_SHELL_OUTPUT_CHARS`. */
  appendShellOutput(id: number, chunk: string): void {
    const current = this.state.shellRun
    if (current?.id !== id || chunk === '' || current.truncated === true) return
    const remaining = MAX_SHELL_OUTPUT_CHARS - current.output.length
    if (chunk.length <= remaining) {
      this.set({ shellRun: { ...current, output: current.output + chunk } })
      return
    }
    const prefix = current.output + chunk.slice(0, remaining)
    const suffix = prefix === '' || prefix.endsWith('\n') ? '[output truncated]\n' : '\n[output truncated]\n'
    this.set({ shellRun: { ...current, output: prefix + suffix, truncated: true } })
  }

  /** Settle the in-flight run into the permanent transcript; a no-op once it's already settled or superseded. */
  finishShellRun(id: number, exitCode: number | null): void {
    if (this.state.shellRun?.id !== id) return
    const { command, output } = this.state.shellRun
    this.set({
      shellRun: undefined,
      shellHistory: [...this.state.shellHistory, { id, command, output, exitCode, afterSeq: this.lastSeq }],
    })
  }

  /** Update the live session's active model selection shown in the status bar. */
  setActiveModel(activeModel: ActiveModelSelection | undefined): void {
    this.set({ activeModel })
  }

  /** Open the `/model` overlay to a fresh, loading provider list. */
  openModelProfile(): void {
    this.set({
      overlay: {
        kind: 'modelProfile',
        modelProfile: {
          view: 'list',
          providers: undefined,
          selected: 0,
          draft: undefined,
          formKey: 0,
          discovered: undefined,
          busy: true,
          error: undefined,
          activeModel: undefined,
          picker: undefined,
          effortPicker: undefined,
        },
      },
    })
  }

  /** Open the `/trajectory` ledger overlay. */
  openTrajectory(): void {
    this.set({ overlay: { kind: 'trajectory' } })
  }

  /** Open the expandable Tool Cards inspector. */
  openToolCards(): void {
    this.set({ overlay: { kind: 'toolCards' } })
  }

  /** Open the `/context` usage overlay. */
  openContext(): void {
    this.set({ overlay: { kind: 'context' } })
  }

  /** Open the `/plugins` loaded-plugin-tree overlay with a snapshotted row list. */
  openPlugins(rows: readonly PluginRow[]): void {
    this.set({ overlay: { kind: 'plugins', rows } })
  }

  /** Open (or refresh) the `/jobs` background-jobs overlay with a snapshotted row list. */
  openJobs(rows: readonly JobRow[]): void {
    this.set({ overlay: { kind: 'jobs', rows } })
  }

  /** Open (or refresh) the `/mcp` servers overlay with a snapshotted row list. */
  openMcp(rows: readonly McpServerRow[]): void {
    this.set({ overlay: { kind: 'mcp', rows } })
  }

  /** Open the `/presets` overlay to a fresh, loading roster. */
  openAgentPresets(init: { current: string | undefined; blank: boolean }): void {
    this.set({
      overlay: {
        kind: 'agentPresets',
        agentPresets: { rows: [], selected: 0, current: init.current, blank: init.blank, busy: true, error: undefined },
      },
    })
  }

  /** Open the `/resume` overlay to a fresh, loading listing. */
  openResume(): void {
    this.set({ overlay: { kind: 'resume', resume: { rows: [], selected: 0, busy: true, error: undefined } } })
  }

  /** Present one pending tool-approval decision, taking over the live region. */
  openApproval(approval: ApprovalPromptState): void {
    this.set({ overlay: { kind: 'approval', approval } })
  }

  /** Present one pending question, taking over the live region. */
  openUserQuestion(userQuestion: QuestionPromptState): void {
    this.set({ overlay: { kind: 'userQuestion', userQuestion } })
  }

  /** Close whichever overlay is open, restoring the normal prompt/status controls. */
  closeOverlay(): void {
    this.set({ overlay: CLOSED_OVERLAY })
  }

  /** Patch the open `/model` overlay's sub-state; a no-op once it's closed. */
  updateModelProfile(patch: Partial<ModelProfileOverlayState>): void {
    if (this.state.overlay.kind !== 'modelProfile') return
    this.set({
      overlay: { kind: 'modelProfile', modelProfile: { ...this.state.overlay.modelProfile, ...patch } },
    })
  }

  /** Patch the open `/presets` overlay's sub-state; a no-op once it's closed. */
  updateAgentPresets(patch: Partial<AgentPresetsOverlayState>): void {
    if (this.state.overlay.kind !== 'agentPresets') return
    this.set({
      overlay: { kind: 'agentPresets', agentPresets: { ...this.state.overlay.agentPresets, ...patch } },
    })
  }

  /** Move the `/presets` overlay's list cursor. */
  selectAgentPresetRow(index: number): void {
    this.updateAgentPresets({ selected: index })
  }

  /** Start viewing one child's own transcript in the primary scroll region, replacing whichever (if any) was shown before, to a fresh, loading view. */
  startViewingChild(init: { childId: string; label: string }): void {
    this.lastViewingChildSeq = -1
    this.set({
      viewingChild: { childId: init.childId, label: init.label, events: [], live: false, busy: true, error: undefined },
    })
  }

  /** Patch the viewed child's sub-state; a no-op once viewing has stopped. */
  updateViewingChild(patch: Partial<ViewingChildState>): void {
    if (this.state.viewingChild === undefined) return
    if (patch.events !== undefined) {
      const events = patch.events.map(event => sanitizeDeep(event))
      this.lastViewingChildSeq = events.at(-1)?.seq ?? -1
      this.set({ viewingChild: { ...this.state.viewingChild, ...patch, events } })
      return
    }
    this.set({ viewingChild: { ...this.state.viewingChild, ...patch } })
  }

  /** Append one further live event to the viewed child's transcript, ignoring duplicates/out-of-order seqs and sanitizing only the newly appended event. */
  appendViewingChildEvent(rawEvent: SessionEvent): void {
    if (this.state.viewingChild === undefined) return
    if (rawEvent.seq <= this.lastViewingChildSeq) return
    const event = sanitizeDeep(rawEvent)
    this.lastViewingChildSeq = event.seq
    this.set({
      viewingChild: {
        ...this.state.viewingChild,
        events: [...this.state.viewingChild.events, event],
      },
    })
  }

  /** Stop viewing a child's transcript, restoring the main transcript in the primary scroll region. */
  stopViewingChild(): void {
    this.lastViewingChildSeq = -1
    this.set({ viewingChild: undefined })
  }

  /** Patch the open `/resume` overlay's sub-state; a no-op once it's closed. */
  updateResume(patch: Partial<ResumeOverlayState>): void {
    if (this.state.overlay.kind !== 'resume') return
    this.set({ overlay: { kind: 'resume', resume: { ...this.state.overlay.resume, ...patch } } })
  }

  /** Move the `/resume` overlay's list cursor. */
  selectResumeRow(index: number): void {
    this.updateResume({ selected: index })
  }

  /** Mark the `@`-mention file index as loading; a no-op once candidates are already present. */
  setFileIndexLoading(): void {
    if (this.state.fileIndex.candidates !== undefined) return
    this.set({ fileIndex: { candidates: undefined, loading: true } })
  }

  /** Settle the `@`-mention file index once `loadFileIndex` resolves. */
  setFileIndex(candidates: readonly string[]): void {
    this.set({ fileIndex: { candidates, loading: false } })
  }

  /** Record a newer npm-published version found by the startup update check; persists for the session (not cleared by `/clear`'s notice reset) until dismissed by a fresh check finding none. */
  setUpdateHint(version: string | undefined): void {
    this.set({ updateHint: version })
  }

  /** Refresh the docked agents-strip roster; see `refreshAgentsStrip` in `index.ts` for when this fires. */
  setAgentsStrip(rows: readonly SubagentRow[]): void {
    this.set({ agentsStrip: rows })
  }

  private set(partial: Partial<TuiState>): void {
    this.state = { ...this.state, ...partial }
    for (const listener of this.listeners) listener()
  }
}
