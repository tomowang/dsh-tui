import { describe, expect, it, vi } from 'vitest'
import type { TuiActions } from '../../src/tui/actions.js'
import { dispatchSlashInput, matchSlashCommands, parseGoalCommand, parsePlanCommand, parseRenameCommand, parseResumeCommand, runSlashCommand } from '../../src/tui/commands.js'

function stubActions(): TuiActions {
  return {
    send: vi.fn(),
    cancel: vi.fn(),
    shutdown: vi.fn(),
    help: vi.fn(),
    recordHistory: vi.fn(),
    clear: vi.fn(),
    cyclePermission: vi.fn(),
    compact: vi.fn(),
    plan: vi.fn(),
    goal: vi.fn(),
    rename: vi.fn(),
    resume: vi.fn(),
    fork: vi.fn(),
    copySessionId: vi.fn(),
    ensureFileIndex: vi.fn(),
    openModelProfile: vi.fn(),
    closeModelProfile: vi.fn(),
    backToProviderList: vi.fn(),
    selectProvider: vi.fn(),
    createProvider: vi.fn(),
    editProvider: vi.fn(),
    saveProvider: vi.fn(),
    deleteProvider: vi.fn(),
    discoverModelsForDraft: vi.fn(),
    clearModelProfileError: vi.fn(),
    openModelPicker: vi.fn(),
    selectModel: vi.fn(),
    closeModelPicker: vi.fn(),
    setActiveModel: vi.fn(),
    selectEffort: vi.fn(),
    closeEffortPicker: vi.fn(),
    applyModelSelection: vi.fn(),
    openTrajectory: vi.fn(),
    closeTrajectory: vi.fn(),
    openContext: vi.fn(),
    closeContext: vi.fn(),
    openPlugins: vi.fn(),
    closePlugins: vi.fn(),
    openJobs: vi.fn(),
    closeJobs: vi.fn(),
    openMcp: vi.fn(),
    closeMcp: vi.fn(),
    openAgentPresets: vi.fn(),
    closeAgentPresets: vi.fn(),
    selectAgentPresetRow: vi.fn(),
    applyAgentPreset: vi.fn(),
    cycleAgentsStrip: vi.fn(),
    closeAgentDetail: vi.fn(),
    openResume: vi.fn(),
    closeResume: vi.fn(),
    selectResumeRow: vi.fn(),
    applyResume: vi.fn(),
  }
}

function totalCalls(actions: TuiActions): number {
  return Object.values(actions).reduce((total, fn) => total + (fn as ReturnType<typeof vi.fn>).mock.calls.length, 0)
}

describe('matchSlashCommands', () => {
  it('ranks prefix matches ahead of fuzzy matches', () => {
    const matches = matchSlashCommands('/m').map(c => c.command)
    expect(matches[0]).toBe('/model')
    expect(matches).toContain('/compact')
  })

  it('matches every command against the bare slash', () => {
    expect(matchSlashCommands('/').length).toBeGreaterThanOrEqual(5)
  })

  it('matches a command against its own full text', () => {
    expect(matchSlashCommands('/compact').map(c => c.command)).toEqual(['/compact'])
  })

  it('matches fuzzy subsequences like /cpt -> /compact and /trj -> /trajectory', () => {
    expect(matchSlashCommands('/cpt').map(c => c.command)).toEqual(['/compact'])
    expect(matchSlashCommands('/trj').map(c => c.command)).toEqual(['/trajectory'])
    expect(matchSlashCommands('/fk').map(c => c.command)).toEqual(['/fork'])
  })

  it('returns nothing for a non-matching query', () => {
    expect(matchSlashCommands('/nope')).toEqual([])
  })

  it('is case-insensitive', () => {
    expect(matchSlashCommands('/M')[0]?.command).toBe('/model')
    expect(matchSlashCommands('/CPT').map(c => c.command)).toEqual(['/compact'])
  })

  it('matches /plan against its own full text', () => {
    expect(matchSlashCommands('/plan').map(c => c.command)).toEqual(['/plan'])
  })
})

describe('parsePlanCommand', () => {
  it('returns an empty argument for bare /plan', () => {
    expect(parsePlanCommand('/plan')).toBe('')
  })

  it('trims surrounding whitespace off the bare command', () => {
    expect(parsePlanCommand('  /plan  ')).toBe('')
  })

  it('returns the off argument verbatim', () => {
    expect(parsePlanCommand('/plan off')).toBe('off')
  })

  it('returns an arbitrary message argument, trimmed', () => {
    expect(parsePlanCommand('/plan investigate the auth bug first ')).toBe('investigate the auth bug first')
  })

  it('does not match a longer command sharing the /plan prefix', () => {
    expect(parsePlanCommand('/plans')).toBeUndefined()
  })

  it('does not match plain text', () => {
    expect(parsePlanCommand('not a command')).toBeUndefined()
  })

  it('does not match an unrelated command', () => {
    expect(parsePlanCommand('/compact')).toBeUndefined()
  })
})

describe('parseGoalCommand', () => {
  it('parses bare /goal as show', () => {
    expect(parseGoalCommand('/goal')).toEqual({ kind: 'show' })
  })

  it('trims surrounding whitespace off the bare command', () => {
    expect(parseGoalCommand('  /goal  ')).toEqual({ kind: 'show' })
  })

  it('parses any other text as a create objective, trimmed', () => {
    expect(parseGoalCommand('/goal ship the release ')).toEqual({ kind: 'create', objective: 'ship the release' })
  })

  it('parses the control words clear/pause/resume', () => {
    expect(parseGoalCommand('/goal clear')).toEqual({ kind: 'clear' })
    expect(parseGoalCommand('/goal pause')).toEqual({ kind: 'pause' })
    expect(parseGoalCommand('/goal resume')).toEqual({ kind: 'resume' })
  })

  it('is case-insensitive for the control words', () => {
    expect(parseGoalCommand('/goal CLEAR')).toEqual({ kind: 'clear' })
    expect(parseGoalCommand('/goal Pause')).toEqual({ kind: 'pause' })
    expect(parseGoalCommand('/goal RESUME')).toEqual({ kind: 'resume' })
  })

  it('treats bare edit as invalid-edit', () => {
    expect(parseGoalCommand('/goal edit')).toEqual({ kind: 'invalid-edit' })
  })

  it('parses "edit <objective>" as an edit, case-insensitively', () => {
    expect(parseGoalCommand('/goal edit ship the docs')).toEqual({ kind: 'edit', objective: 'ship the docs' })
    expect(parseGoalCommand('/goal EDIT ship the docs')).toEqual({ kind: 'edit', objective: 'ship the docs' })
  })

  it('does not match a longer command sharing the /goal prefix', () => {
    expect(parseGoalCommand('/goals')).toBeUndefined()
  })

  it('does not match plain text or another command', () => {
    expect(parseGoalCommand('not a command')).toBeUndefined()
    expect(parseGoalCommand('/plan off')).toBeUndefined()
  })
})

describe('parseRenameCommand', () => {
  it('returns an empty argument for bare /rename', () => {
    expect(parseRenameCommand('/rename')).toBe('')
  })

  it('trims surrounding whitespace off the bare command', () => {
    expect(parseRenameCommand('  /rename  ')).toBe('')
  })

  it('returns the title argument, trimmed', () => {
    expect(parseRenameCommand('/rename  fix the auth bug  ')).toBe('fix the auth bug')
  })

  it('does not match a longer command sharing the /rename prefix', () => {
    expect(parseRenameCommand('/renamed')).toBeUndefined()
  })

  it('does not match plain text or an unrelated command', () => {
    expect(parseRenameCommand('not a command')).toBeUndefined()
    expect(parseRenameCommand('/compact')).toBeUndefined()
  })
})

describe('parseResumeCommand', () => {
  it('returns an empty argument for bare /resume', () => {
    expect(parseResumeCommand('/resume')).toBe('')
  })

  it('trims surrounding whitespace off the bare command', () => {
    expect(parseResumeCommand('  /resume  ')).toBe('')
  })

  it('returns the session id argument, trimmed', () => {
    expect(parseResumeCommand('/resume  session-abc123  ')).toBe('session-abc123')
  })

  it('does not match a longer command sharing the /resume prefix', () => {
    expect(parseResumeCommand('/resumed')).toBeUndefined()
  })

  it('does not match /goal resume — that resumes a paused goal, not a session', () => {
    expect(parseResumeCommand('/goal resume')).toBeUndefined()
  })

  it('does not match plain text or an unrelated command', () => {
    expect(parseResumeCommand('not a command')).toBeUndefined()
    expect(parseResumeCommand('/compact')).toBeUndefined()
  })
})

describe('runSlashCommand', () => {
  it('dispatches /exit to shutdown', () => {
    const actions = stubActions()
    runSlashCommand('/exit', actions)
    expect(actions.shutdown).toHaveBeenCalledTimes(1)
    expect(totalCalls(actions)).toBe(1)
  })

  it('dispatches /quit to shutdown', () => {
    const actions = stubActions()
    runSlashCommand('/quit', actions)
    expect(actions.shutdown).toHaveBeenCalledTimes(1)
    expect(totalCalls(actions)).toBe(1)
  })

  it('dispatches /help to help', () => {
    const actions = stubActions()
    runSlashCommand('/help', actions)
    expect(actions.help).toHaveBeenCalledTimes(1)
    expect(totalCalls(actions)).toBe(1)
  })

  it('dispatches /clear to clear', () => {
    const actions = stubActions()
    runSlashCommand('/clear', actions)
    expect(actions.clear).toHaveBeenCalledTimes(1)
    expect(totalCalls(actions)).toBe(1)
  })

  it('dispatches /model to openModelProfile', () => {
    const actions = stubActions()
    runSlashCommand('/model', actions)
    expect(actions.openModelProfile).toHaveBeenCalledTimes(1)
    expect(totalCalls(actions)).toBe(1)
  })

  it('dispatches /trajectory to openTrajectory', () => {
    const actions = stubActions()
    runSlashCommand('/trajectory', actions)
    expect(actions.openTrajectory).toHaveBeenCalledTimes(1)
    expect(totalCalls(actions)).toBe(1)
  })

  it('dispatches /context to openContext', () => {
    const actions = stubActions()
    runSlashCommand('/context', actions)
    expect(actions.openContext).toHaveBeenCalledTimes(1)
    expect(totalCalls(actions)).toBe(1)
  })

  it('dispatches /plugins to openPlugins', () => {
    const actions = stubActions()
    runSlashCommand('/plugins', actions)
    expect(actions.openPlugins).toHaveBeenCalledTimes(1)
    expect(totalCalls(actions)).toBe(1)
  })

  it('dispatches /presets to openAgentPresets', () => {
    const actions = stubActions()
    runSlashCommand('/presets', actions)
    expect(actions.openAgentPresets).toHaveBeenCalledTimes(1)
    expect(totalCalls(actions)).toBe(1)
  })

  it('dispatches /compact to compact', () => {
    const actions = stubActions()
    runSlashCommand('/compact', actions)
    expect(actions.compact).toHaveBeenCalledTimes(1)
    expect(totalCalls(actions)).toBe(1)
  })

  it('calls nothing for an unrecognized command', () => {
    const actions = stubActions()
    runSlashCommand('/nope', actions)
    expect(totalCalls(actions)).toBe(0)
  })

  it('does not dispatch /plan — CustomEditor routes it through parsePlanCommand/actions.plan instead', () => {
    const actions = stubActions()
    runSlashCommand('/plan', actions)
    expect(totalCalls(actions)).toBe(0)
  })

  it('does not dispatch /goal — CustomEditor routes it through parseGoalCommand/actions.goal instead', () => {
    const actions = stubActions()
    runSlashCommand('/goal', actions)
    expect(totalCalls(actions)).toBe(0)
  })

  it('does not dispatch /rename — CustomEditor routes it through parseRenameCommand/actions.rename instead', () => {
    const actions = stubActions()
    runSlashCommand('/rename', actions)
    expect(totalCalls(actions)).toBe(0)
  })

  it('does not dispatch /resume — CustomEditor routes it through parseResumeCommand/actions.resume instead', () => {
    const actions = stubActions()
    runSlashCommand('/resume', actions)
    expect(totalCalls(actions)).toBe(0)
  })
})

describe('dispatchSlashInput', () => {
  it('routes prefix and fuzzy matches for parse-ahead commands to their bare actions instead of dropping them', () => {
    const planActions = stubActions()
    expect(dispatchSlashInput('/pla', planActions)).toBe(true)
    expect(planActions.plan).toHaveBeenCalledWith('')
    expect(totalCalls(planActions)).toBe(1)

    const goalActions = stubActions()
    expect(dispatchSlashInput('/go', goalActions)).toBe(true)
    expect(goalActions.goal).toHaveBeenCalledWith({ kind: 'show' })
    expect(totalCalls(goalActions)).toBe(1)

    const renameActions = stubActions()
    expect(dispatchSlashInput('/ren', renameActions)).toBe(true)
    expect(renameActions.rename).toHaveBeenCalledWith('')
    expect(totalCalls(renameActions)).toBe(1)

    const resumeActions = stubActions()
    expect(dispatchSlashInput('/res', resumeActions)).toBe(true)
    expect(resumeActions.resume).toHaveBeenCalledWith('')
    expect(totalCalls(resumeActions)).toBe(1)
  })

  it('dispatches parameterized parse-ahead commands with their arguments', () => {
    const actions = stubActions()
    expect(dispatchSlashInput('/plan off', actions)).toBe(true)
    expect(actions.plan).toHaveBeenCalledWith('off')

    expect(dispatchSlashInput('/goal pause', actions)).toBe(true)
    expect(actions.goal).toHaveBeenCalledWith({ kind: 'pause' })

    expect(dispatchSlashInput('/rename fix-auth', actions)).toBe(true)
    expect(actions.rename).toHaveBeenCalledWith('fix-auth')

    expect(dispatchSlashInput('/resume abc123', actions)).toBe(true)
    expect(actions.resume).toHaveBeenCalledWith('abc123')
  })

  it('returns false for plain text and unrecognized slash input', () => {
    const actions = stubActions()
    expect(dispatchSlashInput('hello world', actions)).toBe(false)
    expect(dispatchSlashInput('/nope', actions)).toBe(false)
    expect(totalCalls(actions)).toBe(0)
  })
})
