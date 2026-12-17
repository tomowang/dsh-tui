/**
 * Reads this package's own version from `package.json` at runtime. A
 * TS-level JSON import doesn't fit cleanly here (`tsconfig.json` has no
 * `resolveJsonModule`, and `package.json` sits outside `rootDir: src`), so
 * this sidesteps the TS module graph with a plain `fs` read instead.
 * @module @tomowang/dsh-tui/version
 */

import { readFileSync } from 'node:fs'
import { getDshRuntimeVersion } from '@deepseek-ai/dsh-app-boot'

/** Read once per mount, outside the renderer. Missing metadata must not prevent startup. */
export function readHarnessVersion(): string | undefined {
  try {
    return getDshRuntimeVersion()
  } catch {
    return undefined
  }
}

/** Optional launcher metadata. Never invoke a binary from PATH to paint the banner. */
export function readHcomVersion(env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (env.HCOM_LAUNCHED !== '1' || env.HCOM_TOOL !== 'dsh') return undefined
  const value = env.HCOM_VERSION
  return value && value.length <= 64 && /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(value) ? value : undefined
}

function readPackageJson(): { name: string; version: string } {
  const url = new URL('../package.json', import.meta.url)
  return JSON.parse(readFileSync(url, 'utf8')) as { name: string; version: string }
}

/** @returns the version field from this package's `package.json`. */
export function readPackageVersion(): string {
  return readPackageJson().version
}

/** @returns the name field from this package's `package.json` (its npm registry identity, e.g. for an update check). */
export function readPackageName(): string {
  return readPackageJson().name
}
