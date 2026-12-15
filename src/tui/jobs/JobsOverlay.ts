/**
 * `/jobs` overlay: a scrollable, read-only list of the session's background
 * jobs snapshotted from `ctx.jobs.list(sessionId)` (with `r` to refresh).
 * @module @tomowang/dsh-tui/tui/jobs/JobsOverlay
 */

import type { Component, TUI } from '@earendil-works/pi-tui'
import { Key, matchesKey, truncateToWidth } from '@earendil-works/pi-tui'
import type { TuiActions } from '../actions.js'
import type { TuiStore } from '../store.js'
import type { JobRow, JobRowStatus } from './types.js'
import { theme, fg } from '../theme.js'
import { sanitizeTerminalText } from '../../sanitize.js'

const bold = (s: string): string => `\x1b[1m${s}\x1b[0m`
const secondary = fg(theme.secondary)
const muted = fg(theme.muted)
const accent = fg(theme.accent)
const warning = fg(theme.warning)
const success = fg(theme.success)
const errorColor = fg(theme.error)

function statusColor(status: JobRowStatus): (s: string) => string {
  switch (status) {
    case 'running': return accent
    case 'stopping': return warning
    case 'completed': return success
    case 'killed':
    case 'failed': return errorColor
  }
}

function formatDuration(startedAt: number, finishedAt: number | undefined, now: number): string {
  const ms = Math.max(0, (finishedAt ?? now) - startedAt)
  const totalSeconds = Math.floor(ms / 1000)
  if (totalSeconds < 60) return `${totalSeconds}s`
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}m ${seconds}s`
}

export class JobsOverlay implements Component {
  private scrollOffset = 0

  constructor(
    private readonly tui: TUI,
    private readonly store: TuiStore,
    private readonly actions: TuiActions,
    private readonly now: () => number = Date.now,
  ) {}

  invalidate(): void {}

  private rows(): readonly JobRow[] {
    const overlay = this.store.getSnapshot().overlay
    return overlay.kind === 'jobs' ? overlay.rows : []
  }

  private listHeight(): number {
    const availableRows = Math.max(10, this.tui.terminal.rows - 1)
    const chrome = 2 // header line + footer line
    return Math.max(3, availableRows - chrome)
  }

  private maxOffset(): number {
    return Math.max(0, this.rows().length - this.listHeight())
  }

  render(width: number): string[] {
    const safeWidth = Math.max(1, width)
    const rows = this.rows()
    const listHeight = this.listHeight()
    const offset = Math.min(this.scrollOffset, this.maxOffset())
    const windowedRows = rows.slice(offset, offset + listHeight)
    const runningCount = rows.filter(row => row.status === 'running' || row.status === 'stopping').length
    const failedCount = rows.filter(row => row.status === 'failed' || row.status === 'killed').length
    const lines: string[] = [
      truncateToWidth(bold(secondary(
        `Background jobs (${rows.length}) — ${runningCount} running${failedCount === 0 ? '' : `, ${failedCount} failed`}`,
      )), safeWidth),
    ]
    if (rows.length === 0) {
      lines.push(muted('No background jobs in this session.'))
    } else {
      const now = this.now()
      for (const row of windowedRows) {
        const status = statusColor(row.status)(row.status.padEnd(9))
        const label = sanitizeTerminalText(row.label)
        const duration = formatDuration(row.startedAt, row.finishedAt, now)
        const note = row.progress ?? row.detail
        const notePart = note === undefined ? '' : ` · ${sanitizeTerminalText(note)}`
        lines.push(truncateToWidth(`${status} ${label}${muted(` [${row.kind} · ${duration}${notePart}]`)}`, safeWidth))
      }
    }
    lines.push(truncateToWidth(muted('↑↓ scroll · r refresh · esc close'), safeWidth))
    return lines
  }

  handleInput(data: string): void {
    if (matchesKey(data, Key.escape) || data === 'q') {
      this.actions.closeJobs()
      return
    }
    if (data === 'r' || data === 'R') {
      this.actions.openJobs()
      return
    }
    const listHeight = this.listHeight()
    const maxOffset = this.maxOffset()
    if (matchesKey(data, Key.up)) {
      this.scrollOffset = Math.max(0, this.scrollOffset - 1)
      return
    }
    if (matchesKey(data, Key.down)) {
      this.scrollOffset = Math.min(maxOffset, this.scrollOffset + 1)
      return
    }
    if (matchesKey(data, Key.pageUp)) {
      this.scrollOffset = Math.max(0, this.scrollOffset - listHeight)
      return
    }
    if (matchesKey(data, Key.pageDown)) {
      this.scrollOffset = Math.min(maxOffset, this.scrollOffset + listHeight)
    }
  }
}
