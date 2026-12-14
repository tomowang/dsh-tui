import { describe, expect, it, vi } from 'vitest'
import type { TUI } from '@earendil-works/pi-tui'
import type { TuiActions } from '../../../src/tui/actions.js'
import { McpOverlay } from '../../../src/tui/mcp/McpOverlay.js'
import { TuiStore } from '../../../src/tui/store.js'

const ESC = '\x1b'

function makeTui(rows = 24): TUI {
  return { terminal: { rows } } as unknown as TUI
}

describe('McpOverlay', () => {
  it('renders an empty state when no MCP servers are configured', () => {
    const store = new TuiStore({ events: [] })
    store.openMcp([])
    const actions = { openMcp: vi.fn(), closeMcp: vi.fn() } as unknown as TuiActions
    const overlay = new McpOverlay(makeTui(), store, actions)

    const lines = overlay.render(80)
    expect(lines.some(line => line.includes('MCP servers (0) — 0 connected (0 tools)'))).toBe(true)
    expect(lines.some(line => line.includes('No MCP servers configured.'))).toBe(true)
  })

  it('renders connected and failed servers with tool counts, refreshes on r, and closes on esc', () => {
    const store = new TuiStore({ events: [] })
    store.openMcp([
      { name: 'linear', configured: true, state: 'connected', toolCount: 5, detail: undefined },
      { name: 'notion', configured: true, state: 'failed', toolCount: undefined, detail: 'connection refused' },
      { name: 'github', configured: true, state: 'disabled', toolCount: undefined, detail: undefined },
    ])
    const actions = { openMcp: vi.fn(), closeMcp: vi.fn() } as unknown as TuiActions
    const overlay = new McpOverlay(makeTui(), store, actions)

    const lines = overlay.render(80)
    expect(lines.some(line => line.includes('MCP servers (3) — 1 connected (5 tools), 1 failed'))).toBe(true)
    expect(lines.some(line => line.includes('linear') && line.includes('5 tools'))).toBe(true)
    expect(lines.some(line => line.includes('notion') && line.includes('connection refused'))).toBe(true)
    expect(lines.some(line => line.includes('github'))).toBe(true)

    overlay.handleInput('r')
    expect(actions.openMcp).toHaveBeenCalledTimes(1)

    overlay.handleInput(ESC)
    expect(actions.closeMcp).toHaveBeenCalledTimes(1)
  })
})
