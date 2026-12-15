import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { MountOptions } from '../src/tui/TuiApp.js'
import { mountTui, restoreActiveTerminal } from '../src/tui/TuiApp.js'
import { apply, internals } from '../src/index.js'
import { checkForUpdate } from '../src/updateCheck.js'

vi.mock('../src/tui/TuiApp.js', () => ({
  mountTui: vi.fn(() => ({ unmount: vi.fn(), waitUntilExit: async () => {} })),
  restoreActiveTerminal: vi.fn(),
}))
vi.mock('../src/promptHistory.js', () => ({
  defaultPromptHistoryPath: () => '/unused/history.jsonl',
  loadPromptHistory: () => [],
  appendPromptHistory: async () => {},
}))
vi.mock('../src/updateCheck.js', () => ({ checkForUpdate: vi.fn(async () => undefined) }))

const originalTty = [process.stdin, process.stdout].map(stream => Object.getOwnPropertyDescriptor(stream, 'isTTY'))

afterEach(() => {
  ;[process.stdin, process.stdout].forEach((stream, index) => {
    const descriptor = originalTty[index]
    if (descriptor === undefined) Reflect.deleteProperty(stream, 'isTTY')
    else Object.defineProperty(stream, 'isTTY', descriptor)
  })
  vi.restoreAllMocks()
  vi.mocked(mountTui).mockClear()
  process.removeListener('exit', restoreActiveTerminal)
})

async function start(resume?: string) {
  const ctx = new Context()
  const scoped = new Context()
  const exit = vi.fn()
  const forkData = vi.fn(async (childId: string) => ({
    header: { id: childId },
    close: vi.fn(async () => {}),
  }))
  const sessionEvents = [
    {
      type: 'user/message', seq: 0, time: 0,
      data: createUserMessage({ content: [{ type: 'text', text: 'Fix authentication' }], source: { kind: 'user' } }),
    },
    { type: 'turn/end', seq: 1, time: 1, data: { turn: 1 } },
  ]
  const session = {
    id: 'session-existing',
    snapshotEvents: () => sessionEvents,
    readonlyView: () => ({ fork: forkData }),
  }
  const selected = { provider: 'saved-provider', model: 'saved-model' }
  const modelSelect = vi.fn()
  const agent = {
    session, ctx: scoped, status: 'idle',
    inbox: { nextStep: [], nextTurn: [] },
    model: { current: () => selected, select: modelSelect },
    cancel: vi.fn(),
    whenIdle: async () => {},
  }
  const create = vi.fn(async ({ setup }) => {
    await setup(scoped, agent)
    return { agent, dispose: async () => {} }
  })
  const createFromData = vi.fn(async (data: { header: { id: string } }, { setup }: { setup: (c: Context, a: unknown) => Promise<void> }) => {
    const childAgent = {
      ...agent,
      session: { id: data.header.id, snapshotEvents: () => sessionEvents, readonlyView: () => ({ fork: forkData }) },
    }
    await setup(scoped, childAgent)
    return { agent: childAgent, dispose: async () => {} }
  })
  const getProjections = vi.fn(() => ({ values: { title: 'Existing title', goal: null } }))
  const getProjectionsFromCache = vi.fn((_header: { id: string }, _keys?: readonly string[]) => undefined as { values: { title?: string | null } } | undefined)
  const listPersistence = vi.fn(async () => [] as Array<{ header: { id: string; cwd: string; createdAt: number; version: number } }>)
  const openPersistence = vi.fn(async (_id: string, _mode: string) => ({
    read: async () => ({ events: [] as Array<{ type: string; seq: number; time: number; data: unknown }> }),
    close: async () => {},
  }))
  const rename = vi.fn((_session, title: string) => ({ title }))
  const stream = vi.fn(async function* () {
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text: 'Fix authentication' }
    yield { type: 'block-end', index: 0, block: { type: 'text', text: 'Fix authentication' } }
  })
  const toolGet = vi.fn(() => undefined)
  const resolveModelInfo = vi.fn(async () => ({ provider: 'saved-provider', model: 'saved-model', reasoning: undefined as { efforts: Array<{ id: string; name: string }>; defaultEffort?: string } | undefined }))
  const resolveCallConfig = vi.fn(async () => ({}))
  const saveSelection = vi.fn(async () => {})
  const services = {
    appExit: exit,
    agents: { create, resume: create, createFromData },
    sessions: { flush: vi.fn(async () => {}) },
    tools: { get: toolGet },
    agentDefaultModel: {
      currentSelection: () => ({ provider: 'default-provider', model: 'default-model', reasoningEffort: 'off' }),
      saveSelection,
    },
    sessionProjections: { getProjections, getProjectionsFromCache, onChanged: () => () => {} },
    sessionPersistence: { list: listPersistence, open: openPersistence },
    sessionTitle: { rename },
    llm: { stream, resolveModelInfo, resolveCallConfig },
    subagents: { listDescendants: async () => [
      { kind: 'child', id: 'named-child', name: 'reviewer', label: 'Review code', mode: 'continuable', activity: 'running', hasChildren: false, depth: 1 },
      { kind: 'child', id: 'legacy-child', label: 'Old child', mode: 'one-shot', activity: 'inactive', hasChildren: false, depth: 1 },
    ] },
  }
  // Keep the real Cordis event/effect APIs; substitute only external services.
  vi.spyOn(ctx, 'get').mockImplementation(name => Reflect.get(services, name))
  Object.defineProperty(process.stdin, 'isTTY', { configurable: true, value: true })
  Object.defineProperty(process.stdout, 'isTTY', { configurable: true, value: true })
  vi.spyOn(internals.stdout, 'write').mockImplementation(() => true)
  apply(ctx, { resume })
  await vi.waitFor(() => expect(mountTui).toHaveBeenCalledOnce())
  expect(exit).not.toHaveBeenCalled()
  const options: MountOptions = vi.mocked(mountTui).mock.calls[0][0]
  return { ctx, options, agent, modelSelect, create, createFromData, forkData, getProjections, getProjectionsFromCache, listPersistence, openPersistence, stream, resolveModelInfo, resolveCallConfig, saveSelection, rename, toolGet }
}

describe('DSH release integration', () => {
  it('starts with the persisted model and preserves the configured effort fallback', async () => {
    const { options, create, getProjections } = await start('existing')
    expect(create.mock.calls[0][0]).toMatchObject({
      resumeSessionId: 'session-existing',
      agentOptions: { provider: 'default-provider', model: 'default-model', reasoningEffort: 'off' },
    })
    expect(options).toMatchObject({ provider: 'saved-provider', model: 'saved-model' })
    expect(getProjections.mock.calls[0][1]).toEqual([
      'sessionStats', 'tokenUsage', 'contextPressure', 'contextBreakdown',
      'goal', 'title', 'agentPreset', 'agentPresetSelectable',
    ])
    expect(options.store.getSnapshot().agentsStrip.map(row => row.kind === 'child' ? row.label : '')).toEqual(['Old child', 'reviewer'])
  })

  it('uses the session model and a producer-owned purpose for on-demand rename', async () => {
    const { options, stream, rename } = await start('existing')
    options.actions.rename('')
    await vi.waitFor(() => expect(rename, JSON.stringify(options.store.getSnapshot().notice)).toHaveBeenCalled())
    expect(stream.mock.calls[0][0]).toMatchObject({
      provider: 'saved-provider', model: 'saved-model', purpose: 'dsh-tui-title', sessionId: 'session-existing',
    })
    // Non-reasoning model info omits reasoningEffort instead of risking UNSUPPORTED_REASONING_EFFORT.
    expect(stream.mock.calls[0][0]).not.toHaveProperty('reasoningEffort')
    expect(rename.mock.calls[0][1]).toBe('fix-authentication')
  })

  it('passes reasoningEffort off on /rename when supported and retries without it on UNSUPPORTED_REASONING_EFFORT', async () => {
    const { options, stream, resolveModelInfo, rename } = await start('existing')
    resolveModelInfo.mockResolvedValueOnce({
      provider: 'saved-provider',
      model: 'saved-model',
      reasoning: { efforts: [{ id: 'off', name: 'Off' }, { id: 'high', name: 'High' }] },
    })
    options.actions.rename('')
    await vi.waitFor(() => expect(rename).toHaveBeenCalledTimes(1))
    expect(stream.mock.calls[0][0]).toMatchObject({ reasoningEffort: 'off' })

    // When resolveModelInfo fails and the adapter rejects 'off', retry once without reasoningEffort.
    resolveModelInfo.mockRejectedValueOnce(new Error('info unavailable'))
    stream.mockImplementationOnce(() => {
      throw Object.assign(new Error('unsupported effort'), { code: 'UNSUPPORTED_REASONING_EFFORT' })
    })
    options.actions.rename('')
    await vi.waitFor(() => expect(rename).toHaveBeenCalledTimes(2))
    expect(stream.mock.calls[1][0]).toMatchObject({ reasoningEffort: 'off' })
    expect(stream.mock.calls[2][0]).not.toHaveProperty('reasoningEffort')
  })

  it('scopes tool lookups to the active agent and swallows registry-unavailable errors', async () => {
    const { options, agent, toolGet } = await start('existing')
    options.getTool?.('bash')
    expect(toolGet).toHaveBeenCalledWith('bash', agent)
    toolGet.mockImplementationOnce(() => { throw new Error('TOOL_REGISTRY_UNAVAILABLE') })
    expect(options.getTool?.('bash')).toBeUndefined()
  })

  it('uses cached titles in /resume picker and falls back to log reads on cache miss', async () => {
    const { options, getProjectionsFromCache, listPersistence, openPersistence } = await start('existing')
    const cwd = process.cwd()
    listPersistence.mockResolvedValueOnce([
      { header: { id: 'session-cached', cwd, createdAt: 200, version: 4 } },
      { header: { id: 'session-miss', cwd, createdAt: 100, version: 4 } },
    ])
    getProjectionsFromCache.mockImplementation(header =>
      header.id === 'session-cached' ? { values: { title: 'Cached title' } } : undefined)
    openPersistence.mockResolvedValueOnce({
      read: async () => ({
        events: [{
          type: 'session/title', seq: 1, time: 0,
          data: { title: 'Folded title', messageSeqs: [], source: { kind: 'user' } },
        }],
      }),
      close: async () => {},
    })

    options.actions.openResume()
    await vi.waitFor(() => {
      const overlay = options.store.getSnapshot().overlay
      expect(overlay.kind).toBe('resume')
      if (overlay.kind === 'resume') expect(overlay.resume.busy).toBe(false)
    })

    const overlay = options.store.getSnapshot().overlay
    expect(overlay.kind).toBe('resume')
    if (overlay.kind === 'resume') {
      expect(overlay.resume.rows).toEqual([
        { id: 'cached', title: 'Cached title', createdAt: 200 },
        { id: 'miss', title: 'Folded title', createdAt: 100 },
      ])
    }
    expect(getProjectionsFromCache).toHaveBeenCalledTimes(2)
    expect(openPersistence).toHaveBeenCalledTimes(1)
    expect(openPersistence).toHaveBeenCalledWith('session-miss', 'read')
  })

  it('opens the reasoning-effort picker for reasoning models and switches the live session model', async () => {
    const { options, modelSelect, resolveModelInfo, resolveCallConfig, saveSelection } = await start('existing')
    options.store.openModelProfile()
    resolveModelInfo.mockResolvedValueOnce({
      provider: 'deepseek',
      model: 'deepseek-reasoner',
      reasoning: {
        efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }],
        defaultEffort: 'medium',
      },
    })

    options.actions.setActiveModel('deepseek', 'deepseek-reasoner')
    await vi.waitFor(() => {
      const overlay = options.store.getSnapshot().overlay
      expect(overlay.kind).toBe('modelProfile')
      if (overlay.kind === 'modelProfile') expect(overlay.modelProfile.view).toBe('effort')
    })

    options.actions.applyModelSelection('deepseek', 'deepseek-reasoner', 'high')
    await vi.waitFor(() => expect(saveSelection).toHaveBeenCalled())
    expect(resolveCallConfig).toHaveBeenCalledWith({ provider: 'deepseek', model: 'deepseek-reasoner', reasoningEffort: 'high' })
    expect(modelSelect).toHaveBeenCalledWith({ provider: 'deepseek', model: 'deepseek-reasoner', reasoningEffort: 'high' })
    expect(options.store.getSnapshot().activeModel).toEqual({
      provider: 'deepseek', model: 'deepseek-reasoner', reasoningEffort: 'high',
    })
  })

  it('forks the current session at its latest completed turn and switches to the child', async () => {
    const { options, forkData, createFromData } = await start('existing')
    options.actions.fork()
    await vi.waitFor(() => expect(createFromData).toHaveBeenCalledOnce())
    expect(forkData).toHaveBeenCalledWith(
      expect.stringMatching(/^session-/),
      { at: 1, meta: {} },
    )
    expect(vi.mocked(mountTui)).toHaveBeenCalledTimes(2)
    const childOptions: MountOptions = vi.mocked(mountTui).mock.calls[1][0]
    expect(childOptions.sessionId).not.toBe('session-existing')
    expect(childOptions.store.getSnapshot().notice).toMatch(/^forked from existing → /)
  })

  it('copies the current session id via OSC 52 on /copy-id', async () => {
    const { options } = await start('existing')
    const writeSpy = vi.mocked(internals.stdout.write)
    writeSpy.mockClear()
    options.actions.copySessionId()
    const expected = `\x1b]52;c;${Buffer.from('existing', 'utf8').toString('base64')}\x07`
    expect(writeSpy).toHaveBeenCalledWith(expected)
    expect(options.store.getSnapshot().notice).toBe('copied session id: existing')
  })

  it('transitions multi-question batches directly between questions without dropping to none', async () => {
    const { ctx, options } = await start('existing')
    const kinds: string[] = []
    options.store.subscribe(() => {
      kinds.push(options.store.getSnapshot().overlay.kind)
    })

    const requestPromise = ctx.serial('user-questions/request' as never, {
      questions: [
        { id: 'q1', question: 'First?', options: [{ label: 'A' }] },
        { id: 'q2', question: 'Second?', options: [{ label: 'B' }] },
      ],
    } as never) as Promise<{ answers: Array<{ id: string; selected: string[] }> }>

    const first = options.store.getSnapshot().overlay
    expect(first.kind).toBe('userQuestion')
    if (first.kind === 'userQuestion') expect(first.userQuestion.question).toBe('First?')

    options.actions.answerQuestion({ selected: ['A'], custom: undefined })
    const second = options.store.getSnapshot().overlay
    expect(second.kind).toBe('userQuestion')
    if (second.kind === 'userQuestion') expect(second.userQuestion.question).toBe('Second?')

    options.actions.answerQuestion({ selected: ['B'], custom: undefined })
    expect(options.store.getSnapshot().overlay.kind).toBe('none')
    expect(kinds).toEqual(['userQuestion', 'userQuestion', 'none'])
    await expect(requestPromise).resolves.toEqual({
      answers: [
        { id: 'q1', selected: ['A'] },
        { id: 'q2', selected: ['B'] },
      ],
    })
  })

  it('rejects concurrent ! shell runs and cancels an in-flight shell command cleanly', async () => {
    const { options } = await start('existing')
    options.actions.runShell('sleep 30')
    expect(options.store.getSnapshot().shellRun?.command).toBe('sleep 30')

    // A second concurrent shell command is refused with a notice rather than orphaning the first.
    options.actions.runShell('echo second')
    expect(options.store.getSnapshot().shellRun?.command).toBe('sleep 30')
    expect(options.store.getSnapshot().notice).toContain('already running')

    options.actions.cancelShell()
    expect(options.store.getSnapshot().shellRun).toBeUndefined()
    const record = options.store.getSnapshot().shellHistory.at(-1)
    expect(record?.command).toBe('sleep 30')
    expect(record?.exitCode).toBeNull()
    expect(record?.output).toContain('[interrupted]')
  })

  it('preserves the startup update hint across /clear and computes fork boundaries from array positions', async () => {
    vi.mocked(checkForUpdate).mockResolvedValueOnce('9.9.9')
    const { options, agent, forkData } = await start('existing')
    await vi.waitFor(() => expect(options.store.getSnapshot().updateHint).toBe('9.9.9'))

    // Non-contiguous seqs after turn/end still include trailing metadata seq 12.
    agent.session.snapshotEvents = () => ([
      { type: 'user/message', seq: 5, time: 0, data: createUserMessage({ content: [{ type: 'text', text: 'Hi' }], source: { kind: 'user' } }) },
      { type: 'turn/end', seq: 10, time: 1, data: { turn: 1 } },
      { type: 'session/title', seq: 12, time: 2, data: { title: 'hi', messageSeqs: [], source: { kind: 'user' } } },
    ] as never)
    options.actions.fork()
    await vi.waitFor(() => expect(forkData).toHaveBeenCalledOnce())
    expect(forkData).toHaveBeenCalledWith(expect.stringMatching(/^session-/), { at: 12, meta: {} })

    // The newly mounted forked session retains the startup update hint.
    await vi.waitFor(() => expect(vi.mocked(mountTui)).toHaveBeenCalledTimes(2))
    const forkedOptions: MountOptions = vi.mocked(mountTui).mock.calls[1][0]
    expect(forkedOptions.store.getSnapshot().updateHint).toBe('9.9.9')
  })
})
