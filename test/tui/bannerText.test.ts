import { describe, expect, it } from 'vitest'
import { visibleWidth } from '@earendil-works/pi-tui'
import { buildBannerText } from '../../src/tui/bannerText.js'

describe('buildBannerText', () => {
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
