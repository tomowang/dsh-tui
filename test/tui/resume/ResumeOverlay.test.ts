import { describe, expect, it, vi } from 'vitest'
import type { TUI } from '@earendil-works/pi-tui'
import type { TuiActions } from '../../../src/tui/actions.js'
import { ResumeOverlay } from '../../../src/tui/resume/ResumeOverlay.js'
import { TuiStore } from '../../../src/tui/store.js'

const PG_DOWN = '\x1b[6~'
const END = '\x1b[F'

function makeTui(rows: number): TUI {
  return { terminal: { rows, columns: 80 } } as unknown as TUI
}

describe('ResumeOverlay scrolling', () => {
  it('windows long session lists to terminal height and follows selection with PgDn/End', () => {
    const store = new TuiStore({ events: [] })
    store.openResume()
    const rows = Array.from({ length: 20 }, (_, i) => ({
      id: `sess-${i + 1}`,
      title: `session-${i + 1}`,
      createdAt: Date.now() - i * 60_000,
    }))
    store.updateResume({ rows, busy: false })

    const actions = {
      selectResumeRow: vi.fn((index: number) => store.selectResumeRow(index)),
      applyResume: vi.fn(),
      closeResume: vi.fn(),
    } as unknown as TuiActions

    const overlay = new ResumeOverlay(store, actions, makeTui(8))
    // 8 rows - 1 margin - 2 chrome = 5 visible session rows
    const firstPage = overlay.render(80)
    expect(firstPage.length).toBeLessThanOrEqual(8)
    expect(firstPage[0]).toContain('1-5 of 20')
    expect(firstPage.some(line => line.includes('session-1'))).toBe(true)
    expect(firstPage.some(line => line.includes('session-6'))).toBe(false)

    overlay.handleInput(PG_DOWN)
    const afterPgDn = overlay.render(80)
    expect(afterPgDn.some(line => line.includes('session-6'))).toBe(true)

    overlay.handleInput(END)
    const atEnd = overlay.render(80)
    expect(atEnd[0]).toContain('16-20 of 20')
    expect(atEnd.some(line => line.includes('session-20'))).toBe(true)
  })
})
