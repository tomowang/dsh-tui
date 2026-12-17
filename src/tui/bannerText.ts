/**
 * Pure text builder for the startup banner: a bordered box with the brand
 * logo on the left and session info on the right. Kept dependency-free (no
 * Ink/React) so it's trivial to reason about and test in isolation,
 * mirroring `render.ts`'s hand-rolled ANSI-aware formatting.
 * @module @tomowang/dsh-tui/tui/bannerText
 */

import { truncateToWidth, visibleWidth } from '@earendil-works/pi-tui'
import { LOGO_HALF_BLOCK } from './logoArt.generated.js'
import { theme, fg } from './theme.js'

export interface BannerContent {
  readonly version: string
  readonly harnessVersion?: string
  readonly hcomVersion?: string
  readonly provider: string
  readonly model: string
  readonly cwd: string // already `~`-abbreviated by the caller
}

const ESC = '\x1b['
const bold = (s: string): string => `${ESC}1m${s}${ESC}0m`

const dim = fg(theme.muted)
const primary = fg(theme.primary)

const padVisible = (s: string, width: number): string => s + ' '.repeat(Math.max(0, width - visibleWidth(s)))

const LOGO_WIDTH = 16
const LOGO_MARGIN = 2 // spaces on each side of the logo within the left column
const LEFT_WIDTH = LOGO_WIDTH + LOGO_MARGIN * 2
const MIN_SPLIT_WIDTH = 56
const MAX_WIDTH = 96

/** Pads `rows` with blank lines, split evenly top/bottom, to reach `height`. */
function centerRows(rows: readonly string[], height: number): string[] {
  const pad = Math.max(0, height - rows.length)
  const top = Math.floor(pad / 2)
  const bottom = pad - top
  return [...Array<string>(top).fill(''), ...rows, ...Array<string>(bottom).fill('')]
}

function topBorder(title: string, total: number): string {
  const inner = Math.max(1, total - 2)
  const maxLabel = Math.max(0, inner - 2)
  const label = maxLabel === 0 ? '' : truncateToWidth(` ${title} `, maxLabel)
  const labelWidth = visibleWidth(label)
  const leftDashes = Math.min(3, Math.max(0, inner - labelWidth))
  const rightDashes = Math.max(0, inner - leftDashes - labelWidth)
  return `╭${'─'.repeat(leftDashes)}${label === '' ? '' : primary(label)}${'─'.repeat(rightDashes)}╮`
}

function buildLeftColumn(): string[] {
  const margin = ' '.repeat(LOGO_MARGIN)
  return LOGO_HALF_BLOCK.map(line => margin + padVisible(line, LOGO_WIDTH) + margin)
}

function buildInfoRows(content: BannerContent, width: number, separateHost: boolean): string[] {
  const safeWidth = Math.max(1, width)
  const components = [`TUI v${content.version}`]
  if (content.hcomVersion) components.push(`HCOM v${content.hcomVersion}`)
  const joined = components.join(' | ')
  const versions = visibleWidth(joined) <= safeWidth ? [joined] : components
  if (separateHost && content.harnessVersion) versions.unshift(`DSH v${content.harnessVersion}`)
  return [
    ...versions.map(line => bold(primary(truncateToWidth(line, safeWidth)))),
    '',
    dim(truncateToWidth(`${content.provider}/${content.model}`, safeWidth)),
    dim(truncateToWidth(content.cwd, safeWidth)),
  ]
}

/**
 * Builds the full multi-line banner text, sized to the given terminal
 * width: title bar, then a fixed-width logo column beside a session-info
 * column (vertically centered against each other), then the bottom border.
 * On narrow terminals (< 56 cols), collapses to a single-column box so it
 * never overflows the viewport width.
 */
export function buildBannerText(content: BannerContent, columns: number): string {
  const total = Math.max(12, Math.min(MAX_WIDTH, columns))
  const inner = total - 2
  const brand = 'DeepSeek Harness'
  const title = content.harnessVersion ? `${brand} v${content.harnessVersion}` : brand
  const separateHost = visibleWidth(title) + 6 > total
  const top = topBorder(separateHost ? brand : title, total)
  const bottom = `╰${'─'.repeat(inner)}╯`

  if (total < MIN_SPLIT_WIDTH) {
    const infoWidth = Math.max(1, inner - 2)
    const body = buildInfoRows(content, infoWidth, separateHost).map(line => `│ ${padVisible(line, infoWidth)} │`)
    return [top, ...body, bottom].join('\n')
  }

  const rightWidth = inner - LEFT_WIDTH - 1
  const left = buildLeftColumn()
  const right = buildInfoRows(content, rightWidth, separateHost)
  const height = Math.max(left.length, right.length)
  const leftRows = centerRows(left, height)
  const rightRows = centerRows(right, height)

  const body = leftRows.map(
    (line, i) => `│${padVisible(line, LEFT_WIDTH)}│${padVisible(rightRows[i] ?? '', rightWidth)}│`,
  )
  return [top, ...body, bottom].join('\n')
}
