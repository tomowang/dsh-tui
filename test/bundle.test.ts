import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { applyEntryPatches, parseEntryYaml } from '@deepseek-ai/cordis-plugin-include'
import type { EntryOptions } from '@deepseek-ai/cordis-plugin-loader'
import type { PatchOptions } from '@deepseek-ai/cordis-plugin-include'
import { Config as SubagentConfig } from '@deepseek-ai/dsh-tool-subagent'
import { Config as NativeToolRegistryConfig } from '@deepseek-ai/dsh-tool-registry-native'
import { Config as WorkingDirectoryContextConfig } from '@deepseek-ai/dsh-working-directory-context'

const require = createRequire(import.meta.url)
const baseRequire = createRequire(import.meta.resolve('@deepseek-ai/dsh-base'))
const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

function readYaml(path: string | URL): unknown {
  return parseEntryYaml(readFileSync(path, 'utf8'))
}

const base = applyEntryPatches([], readYaml(baseRequire.resolve('@deepseek-ai/dsh-base/cordis.patch.yml')) as PatchOptions[], () => {}).data
const patches = manifest.dsh.bundle.patch.flatMap((path: string) => readYaml(new URL(`../${path}`, import.meta.url))) as PatchOptions[]
const warnings = vi.fn()
const composed = applyEntryPatches(base, patches, warnings).data
const presets = composed.filter(row => row.name === '@deepseek-ai/dsh-agent-preset')

function allRows(rows: EntryOptions[]): EntryOptions[] {
  return rows.flatMap(row => [row, ...allRows(row.group ? row.config as EntryOptions[] : [])])
}

describe('published DSH base bundle compatibility', () => {
  it('applies every patch target without warnings and declares all five presets', () => {
    expect(warnings.mock.calls).toEqual([])
    expect(presets.map(row => row.config.id)).toEqual(['standard', 'chat', 'ptc', 'minimal', 'cordis'])
    expect(composed.find(row => row.id === 'hmr')?.disabled).toBe(true)
    expect(composed.find(row => row.id === 'tool-agent-team')?.disabled).not.toBe(true)
  })

  it('declares a SemVer range rather than pinning an exact DSH runtime version', () => {
    expect(manifest.engines?.dsh).toBe('^0.3.0-rc.3')
    for (const [pkg, range] of Object.entries(manifest.peerDependencies as Record<string, string>)) {
      if (pkg.startsWith('@deepseek-ai/dsh-')) {
        expect(range, pkg).toBe('^0.3.0-rc.3')
      }
    }
  })

  it.each(presets)('resolves active plugin entry points for $id', async preset => {
    const rows = allRows(preset.config.plugins as EntryOptions[])
    for (const row of rows) {
      if (row.group || row.disabled === true) continue
      let resolved: string
      try {
        resolved = require.resolve(row.name)
      } catch {
        resolved = baseRequire.resolve(row.name)
      }
      const plugin = await import(pathToFileURL(resolved).href)
      expect(plugin.apply ?? plugin.default, row.name).toBeDefined()
      if (row.name === '@deepseek-ai/dsh-tool-subagent') {
        const config = SubagentConfig(row.config)
        if (row.id === 'tool-subagent') {
          expect(config.modelSelection).toBe(true)
          expect(config.modelDiscovery).toBe(true)
        }
      }
      if (row.name === '@deepseek-ai/dsh-tool-registry-native') {
        const config = NativeToolRegistryConfig(row.config)
        if (preset.config.id === 'chat') {
          expect(config.allow).toEqual(['web_search', 'web_fetch'])
        }
      }
      if (row.name === '@deepseek-ai/dsh-working-directory-context') {
        const config = WorkingDirectoryContextConfig(row.config)
        if (preset.config.id === 'chat') {
          expect(config.required).toBe(false)
        }
      }
    }
  })
})
