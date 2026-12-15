/**
 * In-terminal answerer for one `approval/request`: a tool call parked on an
 * `ask` pre-execute decision, waiting for a one-shot allow/reject. `y`/`n`/esc
 * shortcuts since this is the highest-frequency interruption.
 * @module @tomowang/dsh-tui/tui/interaction/ApprovalOverlay
 */

import type { Component } from '@earendil-works/pi-tui'
import { Key, matchesKey, truncateToWidth, wrapTextWithAnsi } from '@earendil-works/pi-tui'
import type { TuiActions } from '../actions.js'
import { theme, fg } from '../theme.js'
import type { ApprovalPromptState } from './types.js'
import { sanitizeTerminalText } from '../../sanitize.js'

const bold = (s: string): string => `\x1b[1m${s}\x1b[0m`
const warning = fg(theme.warning)
const muted = fg(theme.muted)
const success = fg(theme.success)
const errorColor = fg(theme.error)
const invert = (s: string): string => `\x1b[7m${s}\x1b[0m`

const CHOICES = [
  { outcome: 'allowed-once' as const, label: 'Allow once' },
  { outcome: 'rejected' as const, label: 'Reject' },
]

export class ApprovalOverlay implements Component {
  private selected = 0

  constructor(
    private readonly approval: ApprovalPromptState,
    private readonly actions: TuiActions,
  ) {}

  invalidate(): void {}

  render(width: number): string[] {
    const safeWidth = Math.max(1, width)
    const lines: string[] = [truncateToWidth(bold(warning('Approval requested')), safeWidth)]
    const idSuffix = this.approval.callId === undefined ? '' : muted(` (${sanitizeTerminalText(this.approval.callId)})`)
    lines.push(...wrapTextWithAnsi(`Tool: ${bold(sanitizeTerminalText(this.approval.toolName))}${idSuffix}`, safeWidth))
    if (this.approval.reason !== undefined) {
      lines.push(...wrapTextWithAnsi(muted(sanitizeTerminalText(this.approval.reason)), safeWidth))
    }
    CHOICES.forEach((choice, index) => {
      const color = choice.outcome === 'rejected' ? errorColor : success
      const text = truncateToWidth(`${index === this.selected ? '› ' : '  '}${choice.label}`, safeWidth)
      lines.push(color(index === this.selected ? invert(text) : text))
    })
    lines.push(truncateToWidth(muted('↑↓ select · enter confirm · y allow · n/esc reject'), safeWidth))
    return lines
  }

  handleInput(data: string): void {
    if (matchesKey(data, Key.ctrl('c'))) {
      this.actions.cancel()
      return
    }
    if (data === 'y') {
      this.actions.answerApproval('allowed-once')
      return
    }
    if (data === 'n' || matchesKey(data, Key.escape)) {
      this.actions.answerApproval('rejected')
      return
    }
    if (matchesKey(data, Key.up) || matchesKey(data, Key.left)) {
      this.selected = (this.selected - 1 + CHOICES.length) % CHOICES.length
      return
    }
    if (matchesKey(data, Key.down) || matchesKey(data, Key.right)) {
      this.selected = (this.selected + 1) % CHOICES.length
      return
    }
    if (matchesKey(data, Key.enter)) {
      this.actions.answerApproval(CHOICES[this.selected].outcome)
    }
  }
}
