import { describe, expect, it } from 'vitest'
import { isPluginMentionQuery, matchFileCandidates, matchPluginCandidates, mentionQuery } from '../../src/tui/fileMention.js'
import { PromptAutocompleteProvider } from '../../src/tui/promptAutocomplete.js'

describe('mentionQuery', () => {
  it('opens on a bare `@` at the start of the line', () => {
    expect(mentionQuery('@', 1)).toEqual({ isMentionMode: true, query: '', start: 0 })
  })

  it('opens mid-sentence after whitespace', () => {
    expect(mentionQuery('fix @src/index', 14)).toEqual({ isMentionMode: true, query: 'src/index', start: 4 })
  })

  it('tracks the query up to the cursor, not the end of the line', () => {
    expect(mentionQuery('@foo bar', 3)).toEqual({ isMentionMode: true, query: 'fo', start: 0 })
  })

  it('does not open when the `@` is preceded by a non-whitespace character', () => {
    expect(mentionQuery('user@host', 9).isMentionMode).toBe(false)
  })

  it('does not open once whitespace follows the `@`', () => {
    expect(mentionQuery('@ foo', 5).isMentionMode).toBe(false)
  })

  it('does not open without an `@` in the current token', () => {
    expect(mentionQuery('hello world', 11).isMentionMode).toBe(false)
  })

  it('does not open at the very start of an empty buffer', () => {
    expect(mentionQuery('', 0).isMentionMode).toBe(false)
  })
})

describe('matchFileCandidates', () => {
  const candidates = ['src/index.ts', 'src/tui/App.tsx', 'src/tui/PromptInput.tsx', 'test/tui/commands.test.ts', 'README.md']

  it('filters by case-insensitive substring', () => {
    expect(matchFileCandidates(candidates, 'PROMPT')).toEqual(['src/tui/PromptInput.tsx'])
  })

  it('ranks a full path-prefix match before a basename-prefix match, even when longer', () => {
    const result = matchFileCandidates(['readme/file.txt', 'src/readme.txt'], 'readme')
    expect(result[0]).toBe('readme/file.txt')
  })

  it('ranks a basename-prefix match before a plain substring match', () => {
    const result = matchFileCandidates(['a/README.md', 'b/x-README.md'], 'readme')
    expect(result[0]).toBe('a/README.md')
  })

  it('returns nothing for a non-matching query', () => {
    expect(matchFileCandidates(candidates, 'zzz')).toEqual([])
  })

  it('returns every candidate for an empty query, capped at the limit', () => {
    expect(matchFileCandidates(candidates, '', 3)).toHaveLength(3)
  })

  it('respects a custom limit', () => {
    expect(matchFileCandidates(candidates, '', 1)).toHaveLength(1)
  })
})

describe('matchPluginCandidates & PromptAutocompleteProvider', () => {
  const plugins = [
    { id: 'tool-bash', name: '@deepseek-ai/dsh-tool-bash', state: 'active', disabled: false },
    { id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic', state: 'active', disabled: false },
    { id: 'hmr', name: '@deepseek-ai/dsh-hmr', state: undefined, disabled: true },
  ]

  it('matches plugins by id or package name and strips the plugin: prefix', () => {
    expect(isPluginMentionQuery('plugin:bash')).toBe(true)
    expect(matchPluginCandidates(plugins, 'plugin:tool').map(p => p.id)).toEqual(['tool-bash'])
    expect(matchPluginCandidates(plugins, 'compaction').map(p => p.id)).toEqual(['compaction-basic'])
  })

  it('serves plugins for @plugin: and mixes them after files for non-empty @ queries', async () => {
    const provider = new PromptAutocompleteProvider(async () => ['src/index.ts'], () => plugins)
    const signal = new AbortController().signal

    const onlyPlugins = await provider.getSuggestions(['check @plugin:hmr'], 0, 17, { signal })
    expect(onlyPlugins?.items).toEqual([
      { value: 'plugin:hmr', label: 'plugin:hmr', description: '@deepseek-ai/dsh-hmr · off' },
    ])

    const mixed = await provider.getSuggestions(['check @compaction'], 0, 17, { signal })
    expect(mixed?.items).toEqual([
      { value: 'plugin:compaction-basic', label: 'plugin:compaction-basic', description: '@deepseek-ai/dsh-compaction-basic · active' },
    ])
  })
})
