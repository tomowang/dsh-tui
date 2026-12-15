/**
 * `/mcp` overlay: a scrollable, read-only list of managed MCP servers
 * snapshotted from `ctx.mcpManager.list()` (with `r` to refresh).
 * @module @tomowang/dsh-tui/tui/mcp/McpOverlay
 */

import type { Component, TUI } from '@earendil-works/pi-tui'
import { Key, matchesKey, truncateToWidth } from '@earendil-works/pi-tui'
import type { TuiActions } from '../actions.js'
import type { TuiStore } from '../store.js'
import type { McpServerRow, McpServerRowState } from './types.js'
import { theme, fg } from '../theme.js'
import { sanitizeTerminalText } from '../../sanitize.js'

const bold = (s: string): string => `\x1b[1m${s}\x1b[0m`
const secondary = fg(theme.secondary)
const muted = fg(theme.muted)
const accent = fg(theme.accent)
const warning = fg(theme.warning)
const success = fg(theme.success)
const errorColor = fg(theme.error)

const STATE_LABEL: Record<McpServerRowState, string> = {
  connected: 'connected',
  connecting: 'connecting',
  reconnecting: 'reconnect',
  'waiting-credentials': 'auth',
  'waiting-authorization': 'auth',
  disabled: 'disabled',
  closed: 'closed',
  failed: 'failed',
}

function stateColor(state: McpServerRowState): (s: string) => string {
  switch (state) {
    case 'connected': return success
    case 'connecting': return accent
    case 'reconnecting':
    case 'waiting-credentials':
    case 'waiting-authorization': return warning
    case 'disabled':
    case 'closed': return muted
    case 'failed': return errorColor
  }
}

export class McpOverlay implements Component {
  private scrollOffset = 0

  constructor(
    private readonly tui: TUI,
    private readonly store: TuiStore,
    private readonly actions: TuiActions,
  ) {}

  invalidate(): void {}

  private rows(): readonly McpServerRow[] {
    const overlay = this.store.getSnapshot().overlay
    return overlay.kind === 'mcp' ? overlay.rows : []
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
    const connectedCount = rows.filter(row => row.state === 'connected').length
    const failedCount = rows.filter(row => row.state === 'failed').length
    const totalTools = rows.reduce((sum, row) => sum + (row.toolCount ?? 0), 0)
    const lines: string[] = [
      truncateToWidth(bold(secondary(
        `MCP servers (${rows.length}) — ${connectedCount} connected (${totalTools} tools)${failedCount === 0 ? '' : `, ${failedCount} failed`}`,
      )), safeWidth),
    ]
    if (rows.length === 0) {
      lines.push(muted('No MCP servers configured.'))
    } else {
      for (const row of windowedRows) {
        const badge = stateColor(row.state)(STATE_LABEL[row.state].padEnd(10))
        const name = row.state === 'disabled' ? muted(sanitizeTerminalText(row.name)) : sanitizeTerminalText(row.name)
        const parts: string[] = []
        if (row.toolCount !== undefined) parts.push(`${row.toolCount} tool${row.toolCount === 1 ? '' : 's'}`)
        if (row.detail !== undefined) parts.push(sanitizeTerminalText(row.detail))
        const meta = parts.length === 0 ? '' : muted(` (${parts.join(' · ')})`)
        lines.push(truncateToWidth(`${badge} ${name}${meta}`, safeWidth))
      }
    }
    lines.push(truncateToWidth(muted('↑↓ scroll · r refresh · esc close'), safeWidth))
    return lines
  }

  handleInput(data: string): void {
    if (matchesKey(data, Key.escape) || data === 'q') {
      this.actions.closeMcp()
      return
    }
    if (data === 'r' || data === 'R') {
      this.actions.openMcp()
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
