import { describe, expect, it } from 'vitest'
import { visibleWidth } from '@earendil-works/pi-tui'
import { buildBannerText } from '../../src/tui/bannerText.js'

describe('buildBannerText', () => {
  const content = {
    version: '0.11.0',
    harnessVersion: '0.3.0-rc.3',
    provider: 'deepseek',
    model: 'deepseek-flash',
    cwd: '~/demo',
  }

  it.each([36, 40, 55, 56, 80, 96])('labels the host and its extensions at %i columns', width => {
    const lines = buildBannerText({ ...content, hcomVersion: '0.7.31' }, width).split('\n')
    expect(lines[0]).toContain('DeepSeek Harness v0.3.0-rc.3')
    expect(lines.join('\n')).toContain('TUI v0.11.0 | HCOM v0.7.31')
    for (const line of lines) expect(visibleWidth(line)).toBe(width)
  })

  it('moves versions to separate rows on a narrow split pane', () => {
    const lines = buildBannerText({ ...content, hcomVersion: '0.7.31' }, 24).split('\n')
    for (const label of ['DSH v0.3.0-rc.3', 'TUI v0.11.0', 'HCOM v0.7.31']) {
      expect(lines.some(line => line.includes(label))).toBe(true)
    }
    for (const line of lines) expect(visibleWidth(line)).toBe(24)
  })

  it('never labels the plugin version as the runtime or invents an integration', () => {
    const banner = buildBannerText({ ...content, harnessVersion: undefined }, 80)
    expect(banner).toContain('DeepSeek Harness')
    expect(banner).toContain('TUI v0.11.0')
    expect(banner).not.toContain('DeepSeek Harness v')
    expect(banner).not.toContain('HCOM')
    expect(banner).not.toContain('undefined')
  })

  it('truncates long provider/model names and CJK paths so every box row matches the banner width', () => {
    const banner = buildBannerText({
      version: '0.10.4',
      provider: 'openrouter',
      model: 'anthropic/claude-sonnet-4.5-extremely-long-model-identifier',
      cwd: '~/工作目录/非常长的路径/dsh-tui-project',
    }, 64)
    const lines = banner.split('\n')
    for (const line of lines) {
      expect(visibleWidth(line)).toBe(64)
    }
  })

  it('collapses to a single-column box on terminals narrower than 56 columns', () => {
    const banner = buildBannerText({
      version: '0.10.4',
      provider: 'deepseek',
      model: 'deepseek-reasoner',
      cwd: '~/workspace/dsh-tui',
    }, 40)
    const lines = banner.split('\n')
    for (const line of lines) {
      expect(visibleWidth(line)).toBe(40)
    }
    expect(banner).toContain('DeepSeek Harness')
  })
})
