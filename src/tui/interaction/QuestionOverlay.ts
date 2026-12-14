/**
 * In-terminal answerer for one question from `ctx.userQuestions`: the
 * `ask_user_question` tool, or `dsh-plan-mode`'s `exit_plan_mode` review
 * (`approveLabel` set). A cursor moves over the offered options plus a
 * trailing "Other…" row that opens a free-text field; a request with no
 * options starts directly in that field. Space toggles a row for a
 * multi-select question; Enter always submits the current toggled/typed
 * answer.
 * @module @tomowang/dsh-tui/tui/interaction/QuestionOverlay
 */

import type { Component } from '@earendil-works/pi-tui'
import { Key, matchesKey } from '@earendil-works/pi-tui'
import type { TuiActions } from '../actions.js'
import { theme, fg } from '../theme.js'
import { emptyMiniTextField, miniTextFieldInput, renderMiniTextField, type MiniTextFieldState } from '../miniTextField.js'
import type { QuestionPromptState } from './types.js'
import { sanitizeTerminalText } from '../../sanitize.js'

const bold = (s: string): string => `\x1b[1m${s}\x1b[0m`
const secondary = fg(theme.secondary)
const muted = fg(theme.muted)
const invert = (s: string): string => `\x1b[7m${s}\x1b[0m`

/** Detail (e.g. a plan-review's plan markdown) line cap. */
const MAX_DETAIL_LINES = 60

function capDetailLines(detail: string): string[] {
  const lines = detail.split('\n')
  if (lines.length <= MAX_DETAIL_LINES) return lines
  const omitted = lines.length - MAX_DETAIL_LINES
  return [...lines.slice(0, MAX_DETAIL_LINES), `… +${omitted} more line${omitted === 1 ? '' : 's'}`]
}

export class QuestionOverlay implements Component {
  private cursor = 0
  private readonly toggled = new Set<number>()
  private rememberChecked = false
  private customMode: boolean
  private customField: MiniTextFieldState = emptyMiniTextField()
  private readonly visibleOptions: readonly QuestionPromptState['options'][number][]

  constructor(
    private readonly question: QuestionPromptState,
    private readonly actions: TuiActions,
  ) {
    const remember = question.remember
    this.visibleOptions = remember === undefined
      ? question.options
      : question.options.filter(option => option.label !== remember.approve && option.label !== remember.reject)
    this.customMode = this.visibleOptions.length === 0
  }

  invalidate(): void {}

  private resolveSelectedLabel(label: string): string {
    const { remember, approveLabel, rejectLabel } = this.question
    if (!this.rememberChecked || remember === undefined) return label
    if (label === approveLabel) return remember.approve
    if (label === rejectLabel) return remember.reject
    return label
  }

  private submit(): void {
    const custom = this.customField.value.trim()
    if (this.question.multiSelect) {
      const selected = [...this.toggled].sort((a, b) => a - b).map(index => this.resolveSelectedLabel(this.visibleOptions[index].label))
      this.actions.answerQuestion({ selected, custom: custom === '' ? undefined : custom })
      return
    }
    if (this.customMode) {
      this.actions.answerQuestion({ selected: [], custom })
      return
    }
    this.actions.answerQuestion({ selected: [this.resolveSelectedLabel(this.visibleOptions[this.cursor].label)], custom: undefined })
  }

  render(_width: number): string[] {
    // Model-supplied text: sanitized for display only, since the original
    // option labels are what `answerQuestion` hands back.
    const { header, question: text, detail, multiSelect, approveLabel, remember, progress } = this.question
    const options = this.visibleOptions
    const clean = (s: string): string => sanitizeTerminalText(s)
    const otherIndex = options.length
    const lines: string[] = []
    lines.push(bold(secondary(`${clean(header ?? 'Question')}${progress === undefined ? '' : ` — ${progress}`}`)))
    lines.push(clean(text))
    if (detail !== undefined) {
      lines.push('')
      for (const line of capDetailLines(clean(detail))) lines.push(muted(line))
      lines.push('')
    }
    options.forEach((option, index) => {
      const isSelected = !this.customMode && this.cursor === index
      const box = multiSelect ? (this.toggled.has(index) ? '[x] ' : '[ ] ') : ''
      const approve = approveLabel === option.label ? ' (approve)' : ''
      const row = `${isSelected ? '› ' : '  '}${box}${clean(option.label)}${approve}`
      lines.push(isSelected ? invert(row) : row)
      if (option.description !== undefined) lines.push(muted(`    ${clean(option.description)}`))
    })
    if (options.length > 0) {
      const isSelected = !this.customMode && this.cursor === otherIndex
      const row = `${isSelected ? '› ' : '  '}Other…`
      lines.push(isSelected ? invert(row) : row)
    }
    if (remember !== undefined) {
      lines.push(`  ${this.rememberChecked ? '[x]' : '[ ]'} Remember this decision`)
    }
    if (this.customMode) {
      lines.push(`> ${renderMiniTextField(this.customField, true)}`)
    }
    const hint = [
      multiSelect ? '↑↓ move · space toggle · enter submit' : '↑↓ move · enter select',
      remember === undefined ? '' : 'r remember',
      options.length === 0 ? '' : '"Other…" for free text',
      'esc skip',
    ]
      .filter(s => s !== '')
      .join(' · ')
    lines.push(muted(hint))
    return lines
  }

  handleInput(data: string): void {
    const { multiSelect, remember } = this.question
    const options = this.visibleOptions
    const otherIndex = options.length

    if (this.customMode) {
      if (matchesKey(data, Key.escape)) {
        if (options.length > 0) this.customMode = false
        else this.actions.answerQuestion({ selected: [], custom: undefined })
        return
      }
      if (matchesKey(data, Key.enter)) {
        this.submit()
        return
      }
      const next = miniTextFieldInput(this.customField, data)
      if (next !== undefined) this.customField = next
      return
    }

    if (matchesKey(data, Key.escape)) {
      this.actions.answerQuestion({ selected: [], custom: undefined })
      return
    }
    if ((data === 'r' || data === 'R') && remember !== undefined) {
      this.rememberChecked = !this.rememberChecked
      return
    }
    if (options.length === 0) return
    if (matchesKey(data, Key.up)) {
      this.cursor = (this.cursor - 1 + options.length + 1) % (options.length + 1)
      return
    }
    if (matchesKey(data, Key.down)) {
      this.cursor = (this.cursor + 1) % (options.length + 1)
      return
    }
    if (data === ' ' && multiSelect && this.cursor < options.length) {
      if (this.toggled.has(this.cursor)) this.toggled.delete(this.cursor)
      else this.toggled.add(this.cursor)
      return
    }
    if (matchesKey(data, Key.enter)) {
      if (this.cursor === otherIndex) {
        this.customMode = true
        return
      }
      this.submit()
    }
  }
}
