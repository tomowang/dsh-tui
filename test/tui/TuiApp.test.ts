import { describe, expect, it, vi } from 'vitest'
import type { Terminal } from '@earendil-works/pi-tui'
import type { TuiActions } from '../../src/tui/actions.js'
import { TuiStore } from '../../src/tui/store.js'
import { mountTui } from '../../src/tui/TuiApp.js'

class FakeTerminal implements Terminal {
  readonly writes: string[] = []
  onInput: ((data: string) => void) | undefined
  columns = 80
  rows = 24
  kittyProtocolActive = false

  start(onInput: (data: string) => void, _onResize: () => void): void {
    this.onInput = onInput
  }

  stop(): void {
    this.onInput = undefined
  }

  async drainInput(): Promise<void> {}

  write(data: string): void {
    this.writes.push(data)
  }

  moveBy(): void {}
  hideCursor(): void {}
  showCursor(): void {}
  clearLine(): void {}
  clearFromCursor(): void {}
  clearScreen(): void {}
  setTitle(): void {}
  setProgress(): void {}
}

function flushRender(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 25))
}

describe('TuiApp interaction overlay updates', () => {
  it('replaces the inline approval prompt on back-to-back approvals and fires OSC 9 only once', async () => {
    const terminal = new FakeTerminal()
    const store = new TuiStore({ events: [] })
    const actions = {
      answerApproval: vi.fn(),
      answerQuestion: vi.fn(),
      ensureFileIndex: vi.fn(),
    } as unknown as TuiActions

    const handle = mountTui({
      store,
      actions,
      sessionId: 'session-1',
      provider: 'deepseek',
      model: 'deepseek-chat',
      version: '0.10.4',
      cwd: '/tmp',
      promptHistory: [],
      getTool: () => undefined,
      getToolCall: () => undefined,
      terminal,
    })

    try {
      store.openApproval({ toolName: 'bash', callId: 'call-1', reason: 'first command' })
      await flushRender()
      expect(terminal.writes.join('')).toContain('first command')

      // Transition straight to a second queued approval without closing first.
      terminal.writes.length = 0
      store.openApproval({ toolName: 'write_file', callId: 'call-2', reason: 'second file write' })
      await flushRender()

      const output = terminal.writes.join('')
      expect(output).toContain('write_file')
      expect(output).toContain('second file write')
      // OSC 9 should not re-fire when moving directly from approval to approval.
      expect(output).not.toContain('\x1b]9;')
    } finally {
      handle.unmount()
    }
  })

  it('replaces the question overlay on back-to-back questions and fires OSC 9 only once', async () => {
    const terminal = new FakeTerminal()
    const store = new TuiStore({ events: [] })
    const actions = {
      answerApproval: vi.fn(),
      answerQuestion: vi.fn(),
      ensureFileIndex: vi.fn(),
    } as unknown as TuiActions

    const handle = mountTui({
      store,
      actions,
      sessionId: 'session-1',
      provider: 'deepseek',
      model: 'deepseek-chat',
      version: '0.10.4',
      cwd: '/tmp',
      promptHistory: [],
      getTool: () => undefined,
      getToolCall: () => undefined,
      terminal,
    })

    try {
      store.openUserQuestion({
        header: 'Setup',
        question: 'First question?',
        detail: undefined,
        options: [{ label: 'Alpha', description: undefined }],
        multiSelect: false,
        approveLabel: undefined,
        progress: 'Question 1 of 2',
      })
      await flushRender()
      const firstOutput = terminal.writes.join('')
      expect(firstOutput).toContain('First question?')
      expect(firstOutput).toContain('\x1b]9;dsh-tui is waiting for your answer\x07')

      // Transition straight to question 2 without closing to 'none'.
      terminal.writes.length = 0
      store.openUserQuestion({
        header: 'Setup',
        question: 'Second question?',
        detail: undefined,
        options: [{ label: 'Beta', description: undefined }],
        multiSelect: false,
        approveLabel: undefined,
        progress: 'Question 2 of 2',
      })
      await flushRender()

      const secondOutput = terminal.writes.join('')
      expect(secondOutput).toContain('Second question?')
      expect(secondOutput).toContain('Beta')
      expect(secondOutput).not.toContain('\x1b]9;')
    } finally {
      handle.unmount()
    }
  })
})
