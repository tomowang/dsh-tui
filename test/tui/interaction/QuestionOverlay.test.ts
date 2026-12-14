import { describe, expect, it, vi } from 'vitest'
import type { TuiActions } from '../../../src/tui/actions.js'
import { QuestionOverlay } from '../../../src/tui/interaction/QuestionOverlay.js'
import type { QuestionPromptState } from '../../../src/tui/interaction/types.js'

const DOWN = '\x1b[B'
const ENTER = '\r'

function makeOverlay(question: QuestionPromptState): { overlay: QuestionOverlay; answerQuestion: ReturnType<typeof vi.fn> } {
  const answerQuestion = vi.fn()
  const actions = { answerQuestion } as unknown as TuiActions
  return { overlay: new QuestionOverlay(question, actions), answerQuestion }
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
})
