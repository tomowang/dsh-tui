import { describe, expect, it, vi } from 'vitest'
import { getDshRuntimeVersion } from '@deepseek-ai/dsh-app-boot'
import { readHarnessVersion, readHcomVersion } from '../src/version.js'

vi.mock('@deepseek-ai/dsh-app-boot', () => ({ getDshRuntimeVersion: vi.fn() }))

describe('startup versions', () => {
  it('uses the running host version, preserving prerelease labels', () => {
    vi.mocked(getDshRuntimeVersion).mockReturnValueOnce('0.3.0-rc.3')
    expect(readHarnessVersion()).toBe('0.3.0-rc.3')
  })

  it('tolerates missing runtime metadata', () => {
    vi.mocked(getDshRuntimeVersion).mockImplementationOnce(() => { throw new Error('no manifest') })
    expect(readHarnessVersion()).toBeUndefined()
  })

  it('only displays a version from a DSH launch', () => {
    const env = { HCOM_LAUNCHED: '1', HCOM_TOOL: 'dsh', HCOM_VERSION: '0.7.31' }
    expect(readHcomVersion(env)).toBe('0.7.31')
    expect(readHcomVersion({ ...env, HCOM_TOOL: 'other' })).toBeUndefined()
    expect(readHcomVersion({ ...env, HCOM_LAUNCHED: undefined })).toBeUndefined()
    expect(readHcomVersion({ ...env, HCOM_VERSION: undefined })).toBeUndefined()
    expect(readHcomVersion({ ...env, HCOM_VERSION: '0.7.31\x1b[0m' })).toBeUndefined()
  })
})
