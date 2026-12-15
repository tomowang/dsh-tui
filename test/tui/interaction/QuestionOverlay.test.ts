import { describe, expect, it, vi } from 'vitest'
import { visibleWidth, type TUI } from '@earendil-works/pi-tui'
import type { TuiActions } from '../../../src/tui/actions.js'
import { ApprovalOverlay } from '../../../src/tui/interaction/ApprovalOverlay.js'
import { QuestionOverlay } from '../../../src/tui/interaction/QuestionOverlay.js'
import type { QuestionPromptState } from '../../../src/tui/interaction/types.js'

const DOWN = '\x1b[B'
const ENTER = '\r'
const PG_DOWN = '\x1b[6~'

function makeOverlay(
  question: QuestionPromptState,
  tui?: TUI,
): { overlay: QuestionOverlay; answerQuestion: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn> } {
  const answerQuestion = vi.fn()
  const cancel = vi.fn()
  const actions = { answerQuestion, cancel } as unknown as TuiActions
  return { overlay: new QuestionOverlay(question, actions, tui), answerQuestion, cancel }
}

describe('QuestionOverlay remember toggle', () => {
  const approvalQuestion: QuestionPromptState = {
    header: 'Permission',
    question: 'Allow access to Terminal?',
    detail: undefined,
    options: [
      { label: 'Allow once', description: undefined },
      { label: 'Deny', description: undefined },
      { label: 'Always allow', description: undefined },
      { label: 'Always deny', description: undefined },
    ],
    multiSelect: false,
    approveLabel: 'Allow once',
    rejectLabel: 'Deny',
    remember: { approve: 'Always allow', reject: 'Always deny' },
    progress: undefined,
  }

  it('hides the paired remember options and submits one-shot labels while unchecked', () => {
    const { overlay, answerQuestion } = makeOverlay(approvalQuestion)
    const lines = overlay.render(80)
    expect(lines.some(line => line.includes('Allow once'))).toBe(true)
    expect(lines.some(line => line.includes('Deny'))).toBe(true)
    expect(lines.some(line => line.includes('Always allow'))).toBe(false)
    expect(lines.some(line => line.includes('[ ] Remember this decision'))).toBe(true)

    overlay.handleInput(ENTER)
    expect(answerQuestion).toHaveBeenCalledWith({ selected: ['Allow once'], custom: undefined })
  })

  it('maps approve and reject to the persistent remember labels when toggled with r', () => {
    const { overlay, answerQuestion } = makeOverlay(approvalQuestion)
    overlay.handleInput('r')
    expect(overlay.render(80).some(line => line.includes('[x] Remember this decision'))).toBe(true)

    overlay.handleInput(ENTER)
    expect(answerQuestion).toHaveBeenLastCalledWith({ selected: ['Always allow'], custom: undefined })

    overlay.handleInput(DOWN)
    overlay.handleInput(ENTER)
    expect(answerQuestion).toHaveBeenLastCalledWith({ selected: ['Always deny'], custom: undefined })
  })

  it('wraps long plan details to terminal width and scrolls them with PgDn while keeping options visible', () => {
    const planLines = Array.from({ length: 30 }, (_, i) => `Step ${i + 1}: implement detailed change across multiple modules`)
    const tui = { terminal: { rows: 14, columns: 40 } } as unknown as TUI
    const { overlay } = makeOverlay({
      header: 'Plan review',
      question: 'Approve this plan?',
      detail: planLines.join('\n'),
      options: [
        { label: 'Approve', description: 'Begin implementation immediately' },
        { label: 'Keep planning', description: undefined },
      ],
      multiSelect: false,
      approveLabel: 'Approve',
      progress: undefined,
    }, tui)

    const initial = overlay.render(40)
    for (const line of initial) expect(visibleWidth(line)).toBeLessThanOrEqual(40)
    expect(initial.some(line => line.includes('Step 1:'))).toBe(true)
    expect(initial.some(line => line.includes('Approve'))).toBe(true)
    expect(initial.some(line => /lines 1-\d+ of \d+/.test(line))).toBe(true)
    expect(overlay.render(80).some(line => line.includes('PgUp/PgDn scroll'))).toBe(true)

    overlay.render(40)
    overlay.handleInput(PG_DOWN)
    const scrolled = overlay.render(40)
    expect(scrolled.some(line => line.includes('Step 1:'))).toBe(false)
    expect(scrolled.some(line => line.includes('Approve'))).toBe(true)
  })

  it('forwards Ctrl+C to actions.cancel in both QuestionOverlay and ApprovalOverlay', () => {
    const { overlay, cancel } = makeOverlay(approvalQuestion)
    overlay.handleInput('\x03')
    expect(cancel).toHaveBeenCalledTimes(1)

    const approvalCancel = vi.fn()
    const approval = new ApprovalOverlay(
      { toolName: 'bash', callId: 'call-1', reason: 'run tests' },
      { cancel: approvalCancel, answerApproval: vi.fn() } as unknown as TuiActions,
    )
    approval.handleInput('\x03')
    expect(approvalCancel).toHaveBeenCalledTimes(1)
  })
})
