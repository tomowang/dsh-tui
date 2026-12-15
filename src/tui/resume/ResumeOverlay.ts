/**
 * `/resume` picker: the current working directory's past sessions, newest
 * first, each with its folded title when one landed. Cursor lives in the
 * store (`selected`), matching `AgentPresetsOverlay`'s pattern. Loaded once
 * on open (see `loadResumeSessions` in `index.ts`) rather than kept live —
 * the picker is a one-shot action, not a dashboard.
 * @module @tomowang/dsh-tui/tui/resume/ResumeOverlay
 */

import type { Component, TUI } from '@earendil-works/pi-tui'
import { Key, matchesKey, truncateToWidth } from '@earendil-works/pi-tui'
import type { TuiActions } from '../actions.js'
import type { TuiStore } from '../store.js'
import { theme, fg } from '../theme.js'
import { formatAge } from './format.js'
import { sanitizeTitle } from '../../sanitize.js'

const bold = (s: string): string => `\x1b[1m${s}\x1b[0m`
const secondary = fg(theme.secondary)
const muted = fg(theme.muted)
const errorColor = fg(theme.error)
const invert = (s: string): string => `\x1b[7m${s}\x1b[0m`

const DEFAULT_TERMINAL_ROWS = 24

export class ResumeOverlay implements Component {
  private scrollOffset = 0

  constructor(
    private readonly store: TuiStore,
    private readonly actions: TuiActions,
    private readonly tui?: TUI,
  ) {}

  invalidate(): void {}

  private listHeight(hasError: boolean): number {
    const availableRows = Math.max(6, (this.tui?.terminal.rows ?? DEFAULT_TERMINAL_ROWS) - 1)
    const chrome = 2 + (hasError ? 1 : 0) // header + optional error + footer
    return Math.max(1, availableRows - chrome)
  }

  render(width: number): string[] {
    const overlay = this.store.getSnapshot().overlay
    if (overlay.kind !== 'resume') return []
    const { rows, selected, busy, error } = overlay.resume
    const now = Date.now()
    const listHeight = this.listHeight(error !== undefined)
    const clampedSelected = rows.length === 0 ? 0 : Math.max(0, Math.min(rows.length - 1, selected))

    const maxOffset = Math.max(0, rows.length - listHeight)
    let offset = Math.max(0, Math.min(this.scrollOffset, maxOffset))
    if (clampedSelected < offset) offset = clampedSelected
    else if (clampedSelected >= offset + listHeight) offset = clampedSelected - listHeight + 1
    this.scrollOffset = offset

    const end = Math.min(rows.length, offset + listHeight)
    const rangeHint = rows.length > listHeight ? ` (${offset + 1}-${end} of ${rows.length})` : ''
    const lines: string[] = [truncateToWidth(bold(secondary(`Resume a session${rangeHint}`)), width)]
    if (error !== undefined) lines.push(truncateToWidth(errorColor(error), width))
    if (busy && rows.length === 0) lines.push(muted('Loading…'))
    for (let index = offset; index < end; index++) {
      const row = rows[index]
      const label = row.title === undefined ? muted(`${row.id} (untitled)`) : sanitizeTitle(row.title)
      const age = muted(formatAge(row.createdAt, now))
      const row0 = truncateToWidth(`${index === clampedSelected ? '› ' : '  '}${label}  ${age}`, width)
      lines.push(index === clampedSelected ? invert(row0) : row0)
    }
    if (rows.length === 0 && !busy) lines.push(muted('No past sessions in this directory.'))
    lines.push(truncateToWidth(muted('↑↓/PgUp/PgDn select · enter resume · esc close'), width))
    return lines
  }

  handleInput(data: string): void {
    const overlay = this.store.getSnapshot().overlay
    if (overlay.kind !== 'resume') return
    const { rows, selected, error } = overlay.resume
    if (matchesKey(data, Key.escape) || data === 'q') {
      this.actions.closeResume()
      return
    }
    if (rows.length === 0) return
    const page = this.listHeight(error !== undefined)
    if (matchesKey(data, Key.up)) {
      this.actions.selectResumeRow(Math.max(0, selected - 1))
      return
    }
    if (matchesKey(data, Key.down)) {
      this.actions.selectResumeRow(Math.min(rows.length - 1, selected + 1))
      return
    }
    if (matchesKey(data, Key.pageUp)) {
      this.actions.selectResumeRow(Math.max(0, selected - page))
      return
    }
    if (matchesKey(data, Key.pageDown)) {
      this.actions.selectResumeRow(Math.min(rows.length - 1, selected + page))
      return
    }
    if (matchesKey(data, Key.home)) {
      this.actions.selectResumeRow(0)
      return
    }
    if (matchesKey(data, Key.end)) {
      this.actions.selectResumeRow(rows.length - 1)
      return
    }
    if (matchesKey(data, Key.enter)) {
      const row = rows[selected]
      if (row !== undefined) this.actions.applyResume(row.id)
    }
  }
}
