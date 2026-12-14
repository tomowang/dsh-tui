import { describe, expect, it, vi } from 'vitest'
import type { TUI } from '@earendil-works/pi-tui'
import type { TuiActions } from '../../../src/tui/actions.js'
import { JobsOverlay } from '../../../src/tui/jobs/JobsOverlay.js'
import { TuiStore } from '../../../src/tui/store.js'

const ESC = '\x1b'

function makeTui(rows = 24): TUI {
  return { terminal: { rows } } as unknown as TUI
}

describe('JobsOverlay', () => {
  it('renders an empty state when the session has no background jobs', () => {
    const store = new TuiStore({ events: [] })
    store.openJobs([])
    const actions = { openJobs: vi.fn(), closeJobs: vi.fn() } as unknown as TuiActions
    const overlay = new JobsOverlay(makeTui(), store, actions, () => 10_000)

    const lines = overlay.render(80)
    expect(lines.some(line => line.includes('Background jobs (0) — 0 running'))).toBe(true)
    expect(lines.some(line => line.includes('No background jobs in this session.'))).toBe(true)
  })

  it('renders running and settled jobs with durations, refreshes on r, and closes on esc', () => {
    const store = new TuiStore({ events: [] })
    store.openJobs([
      {
        id: 'bash-1',
        kind: 'bash',
        label: 'pnpm test',
        status: 'running',
        progress: '3/10',
        detail: undefined,
        startedAt: 5_000,
        finishedAt: undefined,
      },
      {
        id: 'bash-2',
        kind: 'bash',
        label: 'pnpm build',
        status: 'failed',
        progress: undefined,
        detail: 'exit code: 1',
        startedAt: 0,
        finishedAt: 65_000,
      },
    ])
    const actions = { openJobs: vi.fn(), closeJobs: vi.fn() } as unknown as TuiActions
    const overlay = new JobsOverlay(makeTui(), store, actions, () => 17_000)

    const lines = overlay.render(80)
    expect(lines.some(line => line.includes('Background jobs (2) — 1 running, 1 failed'))).toBe(true)
    expect(lines.some(line => line.includes('pnpm test') && line.includes('12s') && line.includes('3/10'))).toBe(true)
    expect(lines.some(line => line.includes('pnpm build') && line.includes('1m 5s') && line.includes('exit code: 1'))).toBe(true)

    overlay.handleInput('r')
    expect(actions.openJobs).toHaveBeenCalledTimes(1)

    overlay.handleInput(ESC)
    expect(actions.closeJobs).toHaveBeenCalledTimes(1)
  })
})
