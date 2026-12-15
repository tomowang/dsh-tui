/**
 * Terminal-only commands the prompt intercepts before text reaches the
 * agent. Data-driven so `PromptInput` can both dispatch on submit and render
 * a filtered picker while the reader is still typing.
 * @module @tomowang/dsh-tui/tui/commands
 */

import type { TuiActions } from './actions.js'

export interface SlashCommand {
  readonly command: string
  readonly description: string
}

export const SLASH_COMMANDS: readonly SlashCommand[] = [
  { command: '/help', description: 'Show help and available commands' },
  { command: '/model', description: 'Manage LLM provider profiles' },
  { command: '/trajectory', description: 'Browse the turn/step event ledger' },
  { command: '/tools', description: 'Browse and expand tool cards' },
  { command: '/context', description: 'Show context window usage' },
  { command: '/plugins', description: 'Show the loaded plugin tree' },
  { command: '/jobs', description: 'Show background jobs for this session' },
  { command: '/mcp', description: 'Show managed MCP servers and tool counts' },
  { command: '/presets', description: 'Show and switch agent presets (only while the session is blank)' },
  { command: '/goal', description: 'Set or view the long-running goal: /goal <objective> | clear | edit <objective> | pause | resume' },
  { command: '/plan', description: 'Enter plan mode, optionally with a message; /plan off to leave' },
  { command: '/compact', description: 'Summarize and compact session history' },
  { command: '/rename', description: 'Rename the session: /rename [title] (auto-generates if omitted)' },
  { command: '/resume', description: 'Resume a session: /resume [sessionId] (opens picker if omitted)' },
  { command: '/copy-id', description: 'Copy the current session id to the clipboard' },
  { command: '/fork', description: 'Branch the current session into a new session' },
  { command: '/clear', description: 'Clear the screen and start a new session' },
  { command: '/exit', description: 'Exit dsh-tui' },
  { command: '/quit', description: 'Exit dsh-tui' },
]

/** Widest command text, so the dropdown can pad every row's description to the same column. */
export const SLASH_COMMAND_WIDTH = Math.max(...SLASH_COMMANDS.map(c => c.command.length))

/**
 * Match `needle` as an ordered subsequence of `haystack` (both lowercase).
 * Returns a lower-is-better rank (total gap + start offset) or `undefined`
 * when `needle` is not a subsequence.
 */
function fuzzySubsequenceScore(needle: string, haystack: string): number | undefined {
  let hi = 0
  let first = -1
  let gaps = 0
  let prev = -1
  for (let ni = 0; ni < needle.length; ni++) {
    const ch = needle[ni]
    const found = haystack.indexOf(ch, hi)
    if (found < 0) return undefined
    if (first < 0) first = found
    if (prev >= 0) gaps += found - prev - 1
    prev = found
    hi = found + 1
  }
  return gaps * 10 + (first < 0 ? 0 : first)
}

export function matchSlashCommands(query: string): readonly SlashCommand[] {
  if (query === '' || query === '/') return SLASH_COMMANDS
  const lower = query.toLowerCase()
  const needle = lower.startsWith('/') ? lower.slice(1) : lower
  const prefix: SlashCommand[] = []
  const fuzzy: Array<{ cmd: SlashCommand; score: number }> = []
  for (const cmd of SLASH_COMMANDS) {
    const name = cmd.command.slice(1).toLowerCase()
    if (name.startsWith(needle)) {
      prefix.push(cmd)
    } else {
      const score = fuzzySubsequenceScore(needle, name)
      if (score !== undefined) fuzzy.push({ cmd, score })
    }
  }
  fuzzy.sort((a, b) => a.score - b.score)
  return [...prefix, ...fuzzy.map(entry => entry.cmd)]
}

export function commandQuery(value: string): { isCommandMode: boolean; matches: readonly SlashCommand[] } {
  // A trailing space (but no *internal* whitespace) still counts as command
  // mode, so `"/clear "` behaves like `value.trim() === '/clear'`.
  const query = value.trim()
  const isCommandMode = value.startsWith('/') && !/\s/.test(query)
  return { isCommandMode, matches: isCommandMode ? matchSlashCommands(query) : [] }
}

/** `/plan` on its own, or followed by whitespace — matches the harness's own `/plan [message]`/`/plan off` syntax. */
const PLAN_COMMAND = /^\/plan(?:$|\s)/u

/**
 * `/plan`'s argument takes free text (a message, or the literal `off`), so unlike every other
 * command it can't route through {@link matchSlashCommands}'s whitespace-free matching.
 * @param text - Raw submitted line.
 * @returns The trimmed argument text, or `undefined` when `text` isn't a `/plan` invocation.
 */
export function parsePlanCommand(text: string): string | undefined {
  const trimmed = text.trim()
  if (!PLAN_COMMAND.test(trimmed)) return undefined
  return trimmed.slice('/plan'.length).trim()
}

/** One parsed `/goal` invocation, mirroring `@deepseek-ai/dsh-command-goal`'s `GoalCommand` union. */
export type GoalCommand =
  | { readonly kind: 'show' }
  | { readonly kind: 'create'; readonly objective: string }
  | { readonly kind: 'edit'; readonly objective: string }
  | { readonly kind: 'invalid-edit' }
  | { readonly kind: 'pause' }
  | { readonly kind: 'resume' }
  | { readonly kind: 'clear' }

/** `/goal` on its own, or followed by whitespace — its objective is free text, so it shares `/plan`'s parse-ahead shape. */
const GOAL_COMMAND = /^\/goal(?:$|\s)/u

/**
 * Parse a `/goal` invocation exactly the way `@deepseek-ai/dsh-command-goal`'s own
 * `parseGoalCommand` does — bare `/goal` shows the current goal, the control words
 * `clear`/`pause`/`resume` (case-insensitive) mutate it, `edit <objective>` replaces
 * the objective (bare `edit` is an error), and any other text is a create objective.
 * @param text - Raw submitted line.
 * @returns The parsed command, or `undefined` when `text` isn't a `/goal` invocation.
 */
export function parseGoalCommand(text: string): GoalCommand | undefined {
  const trimmed = text.trim()
  if (!GOAL_COMMAND.test(trimmed)) return undefined
  const input = trimmed.slice('/goal'.length).trim()
  if (input.length === 0) return { kind: 'show' }
  const control = input.toLowerCase()
  if (control === 'clear') return { kind: 'clear' }
  if (control === 'pause') return { kind: 'pause' }
  if (control === 'resume') return { kind: 'resume' }
  if (control === 'edit') return { kind: 'invalid-edit' }
  if (/^edit(?=\s)/iu.test(input)) return { kind: 'edit', objective: input.slice(4).trim() }
  return { kind: 'create', objective: input }
}

/** `/rename` on its own, or followed by whitespace — its title is free text, so it shares `/plan`'s parse-ahead shape. */
const RENAME_COMMAND = /^\/rename(?:$|\s)/u

/**
 * `/rename`'s argument is the new title as free text, so like `/plan` and
 * `/goal` it can't route through {@link matchSlashCommands}'s
 * whitespace-free matching.
 * @param text - Raw submitted line.
 * @returns The trimmed title argument (possibly empty, for the caller to reject as a usage error), or `undefined` when `text` isn't a `/rename` invocation.
 */
export function parseRenameCommand(text: string): string | undefined {
  const trimmed = text.trim()
  if (!RENAME_COMMAND.test(trimmed)) return undefined
  return trimmed.slice('/rename'.length).trim()
}

/** `/resume` on its own, or followed by whitespace — distinct from `/goal resume`, which resumes a paused goal rather than switching sessions. */
const RESUME_COMMAND = /^\/resume(?:$|\s)/u

/**
 * `/resume`'s argument is a persisted session id, so like `/rename` it takes
 * free text rather than routing through the whitespace-free matcher. IDs
 * don't contain whitespace in practice, but the raw remainder is returned
 * unsplit so the caller decides how to report a malformed one.
 * @param text - Raw submitted line.
 * @returns The trimmed session id argument (possibly empty, for the caller to reject as a usage error), or `undefined` when `text` isn't a `/resume` invocation.
 */
export function parseResumeCommand(text: string): string | undefined {
  const trimmed = text.trim()
  if (!RESUME_COMMAND.test(trimmed)) return undefined
  return trimmed.slice('/resume'.length).trim()
}

export function runSlashCommand(command: string, actions: TuiActions): void {
  switch (command) {
    case '/help':
      actions.help()
      return
    case '/exit':
    case '/quit':
      actions.shutdown()
      return
    case '/clear':
      actions.clear()
      return
    case '/model':
      actions.openModelProfile()
      return
    case '/trajectory':
      actions.openTrajectory()
      return
    case '/tools':
      actions.openToolCards()
      return
    case '/context':
      actions.openContext()
      return
    case '/plugins':
      actions.openPlugins()
      return
    case '/jobs':
      actions.openJobs()
      return
    case '/mcp':
      actions.openMcp()
      return
    case '/presets':
      actions.openAgentPresets()
      return
    case '/compact':
      actions.compact()
      return
    case '/fork':
      actions.fork()
      return
    case '/copy-id':
      actions.copySessionId()
      return
  }
}

/**
 * Parse and dispatch one submitted prompt line if it matches a terminal slash
 * command — either a free-text parse-ahead command (`/plan`, `/goal`,
 * `/rename`, `/resume`) or a whitespace-free prefix/fuzzy match via
 * {@link matchSlashCommands}. Routing prefix/fuzzy matches for the four
 * parse-ahead commands to their bare-invocation actions ensures inputs like
 * `/pla`, `/go`, `/ren`, or `/res` never fall into `runSlashCommand`'s
 * intentional no-op gap.
 * @returns `true` when dispatched as a slash command; `false` when the caller should send `trimmed` to the agent.
 */
export function dispatchSlashInput(trimmed: string, actions: TuiActions): boolean {
  const planArgs = parsePlanCommand(trimmed)
  if (planArgs !== undefined) {
    actions.plan(planArgs)
    return true
  }
  const goalCommand = parseGoalCommand(trimmed)
  if (goalCommand !== undefined) {
    actions.goal(goalCommand)
    return true
  }
  const renameTitle = parseRenameCommand(trimmed)
  if (renameTitle !== undefined) {
    actions.rename(renameTitle)
    return true
  }
  const resumeSessionId = parseResumeCommand(trimmed)
  if (resumeSessionId !== undefined) {
    actions.resume(resumeSessionId)
    return true
  }
  const matches = trimmed.startsWith('/') && !/\s/.test(trimmed) ? matchSlashCommands(trimmed) : []
  if (matches.length === 0) return false
  const command = matches[0].command
  switch (command) {
    case '/plan':
      actions.plan('')
      return true
    case '/goal':
      actions.goal({ kind: 'show' })
      return true
    case '/rename':
      actions.rename('')
      return true
    case '/resume':
      actions.resume('')
      return true
    default:
      runSlashCommand(command, actions)
      return true
  }
}
