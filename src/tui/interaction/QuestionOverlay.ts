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

import type { Component, TUI } from '@earendil-works/pi-tui'
import { Key, matchesKey, truncateToWidth, wrapTextWithAnsi } from '@earendil-works/pi-tui'
import type { TuiActions } from '../actions.js'
import { theme, fg } from '../theme.js'
import { emptyMiniTextField, miniTextFieldInput, renderMiniTextField, type MiniTextFieldState } from '../miniTextField.js'
import type { QuestionPromptState } from './types.js'
import { sanitizeTerminalText } from '../../sanitize.js'

const bold = (s: string): string => `\x1b[1m${s}\x1b[0m`
const secondary = fg(theme.secondary)
const muted = fg(theme.muted)
const invert = (s: string): string => `\x1b[7m${s}\x1b[0m`

const DEFAULT_TERMINAL_ROWS = 24
const DEFAULT_TERMINAL_COLS = 80

export class QuestionOverlay implements Component {
  private cursor = 0
  private readonly toggled = new Set<number>()
  private rememberChecked = false
  private customMode: boolean
  private customField: MiniTextFieldState = emptyMiniTextField()
  private detailScrollOffset = 0
  private lastWidth = DEFAULT_TERMINAL_COLS
  private readonly visibleOptions: readonly QuestionPromptState['options'][number][]

  constructor(
    private readonly question: QuestionPromptState,
    private readonly actions: TuiActions,
    private readonly tui?: TUI,
  ) {
    const remember = question.remember
    this.visibleOptions = remember === undefined
      ? question.options
      : question.options.filter(option => option.label !== remember.approve && option.label !== remember.reject)
    this.customMode = this.visibleOptions.length === 0
  }

  invalidate(): void {}

  private wrappedDetailLines(width: number): string[] {
    if (this.question.detail === undefined) return []
    const clean = sanitizeTerminalText(this.question.detail)
    return wrapTextWithAnsi(clean, Math.max(1, width))
  }

  private detailViewportRows(nonDetailLineCount: number): number {
    const available = Math.max(8, (this.tui?.terminal.rows ?? DEFAULT_TERMINAL_ROWS) - 1)
    // Reserve 2 blank separator lines around the detail block plus 1 optional range line.
    return Math.max(3, available - nonDetailLineCount - 3)
  }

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

  private buildNonDetailParts(width: number): { head: string[]; tail: string[]; hasOverflowDetail: (detailTotal: number) => boolean } {
    const { header, question: text, multiSelect, approveLabel, remember, progress } = this.question
    const options = this.visibleOptions
    const clean = (s: string): string => sanitizeTerminalText(s)
    const otherIndex = options.length
    const safeWidth = Math.max(1, width)

    const head: string[] = [
      truncateToWidth(bold(secondary(`${clean(header ?? 'Question')}${progress === undefined ? '' : ` — ${progress}`}`)), safeWidth),
      ...wrapTextWithAnsi(clean(text), safeWidth),
    ]
    const tail: string[] = []
    options.forEach((option, index) => {
      const isSelected = !this.customMode && this.cursor === index
      const box = multiSelect ? (this.toggled.has(index) ? '[x] ' : '[ ] ') : ''
      const approve = approveLabel === option.label ? ' (approve)' : ''
      const row = truncateToWidth(`${isSelected ? '› ' : '  '}${box}${clean(option.label)}${approve}`, safeWidth)
      tail.push(isSelected ? invert(row) : row)
      if (option.description !== undefined) {
        const descWidth = Math.max(1, safeWidth - 4)
        for (const descLine of wrapTextWithAnsi(clean(option.description), descWidth)) {
          tail.push(muted(`    ${descLine}`))
        }
      }
    })
    if (options.length > 0) {
      const isSelected = !this.customMode && this.cursor === otherIndex
      const row = `${isSelected ? '› ' : '  '}Other…`
      tail.push(isSelected ? invert(row) : row)
    }
    if (remember !== undefined) {
      tail.push(`  ${this.rememberChecked ? '[x]' : '[ ]'} Remember this decision`)
    }
    if (this.customMode) {
      tail.push(truncateToWidth(`> ${renderMiniTextField(this.customField, true)}`, safeWidth))
    }
    return {
      head,
      tail,
      hasOverflowDetail: (detailTotal: number) => detailTotal > this.detailViewportRows(head.length + tail.length + 1),
    }
  }

  render(width: number): string[] {
    this.lastWidth = width
    const { multiSelect, remember } = this.question
    const options = this.visibleOptions
    const safeWidth = Math.max(1, width)
    const { head, tail } = this.buildNonDetailParts(safeWidth)
    const lines: string[] = [...head]

    let detailOverflowing = false
    if (this.question.detail !== undefined) {
      const wrapped = this.wrappedDetailLines(safeWidth)
      const viewport = this.detailViewportRows(head.length + tail.length + 1)
      const maxOffset = Math.max(0, wrapped.length - viewport)
      const offset = Math.max(0, Math.min(this.detailScrollOffset, maxOffset))
      this.detailScrollOffset = offset
      detailOverflowing = wrapped.length > viewport
      const visible = wrapped.slice(offset, offset + viewport)
      lines.push('')
      if (detailOverflowing) {
        lines.push(muted(`lines ${offset + 1}-${offset + visible.length} of ${wrapped.length}`))
      }
      for (const line of visible) lines.push(muted(line))
      lines.push('')
    }

    lines.push(...tail)
    const hint = [
      multiSelect ? '↑↓ move · space toggle · enter submit' : '↑↓ move · enter select',
      detailOverflowing ? 'PgUp/PgDn scroll' : '',
      remember === undefined ? '' : 'r remember',
      options.length === 0 ? '' : '"Other…" for free text',
      'esc skip',
    ]
      .filter(s => s !== '')
      .join(' · ')
    lines.push(truncateToWidth(muted(hint), safeWidth))
    return lines
  }

  private scrollDetail(delta: number): void {
    if (this.question.detail === undefined) return
    const width = Math.max(1, this.lastWidth)
    const { head, tail } = this.buildNonDetailParts(width)
    const viewport = this.detailViewportRows(head.length + tail.length + 1)
    const total = this.wrappedDetailLines(width).length
    const maxOffset = Math.max(0, total - viewport)
    this.detailScrollOffset = Math.max(0, Math.min(maxOffset, this.detailScrollOffset + delta))
  }

  handleInput(data: string): void {
    if (matchesKey(data, Key.ctrl('c'))) {
      this.actions.cancel()
      return
    }
    const { multiSelect, remember } = this.question
    const options = this.visibleOptions
    const otherIndex = options.length

    if (this.question.detail !== undefined) {
      const width = Math.max(1, this.lastWidth)
      const { head, tail } = this.buildNonDetailParts(width)
      const page = this.detailViewportRows(head.length + tail.length + 1)
      if (matchesKey(data, Key.pageUp)) {
        this.scrollDetail(-page)
        return
      }
      if (matchesKey(data, Key.pageDown)) {
        this.scrollDetail(page)
        return
      }
      if (!this.customMode && matchesKey(data, Key.home)) {
        this.detailScrollOffset = 0
        return
      }
      if (!this.customMode && matchesKey(data, Key.end)) {
        this.scrollDetail(Number.MAX_SAFE_INTEGER)
        return
      }
    }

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
