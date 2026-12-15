/**
 * A tiny hand-rolled single-line text buffer (value + cursor, insert/
 * backspace/delete/left/right/home/end) shared by the handful of overlays
 * that need one embedded field inside otherwise-custom keyboard handling
 * (`QuestionOverlay`'s free-text answer, `TrajectoryOverlay`'s filter,
 * `ProviderForm`'s fields, `ModelListEditor`'s add-id field) — replacing
 * `ink-text-input` without wrestling with pi-tui's focus model, which only
 * tracks one focused `Component` at a time and has no built-in way to
 * delegate keystrokes to a field nested inside a larger custom overlay.
 * @module @tomowang/dsh-tui/tui/miniTextField
 */

import { Key, matchesKey } from '@earendil-works/pi-tui'
import { sanitizeTerminalText } from '../sanitize.js'

const BRACKETED_PASTE_START = '\x1b[200~'
const BRACKETED_PASTE_END = '\x1b[201~'
// eslint-disable-next-line no-control-regex -- rejecting C0/DEL/C1 control bytes requires their literal code points.
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f-\x9f]/

export interface MiniTextFieldState {
  readonly value: string
  readonly cursor: number
}

export function emptyMiniTextField(value = ''): MiniTextFieldState {
  return { value, cursor: value.length }
}

/** Insert `text` at the current cursor position. */
function insertAtCursor(state: MiniTextFieldState, text: string): MiniTextFieldState {
  return {
    value: state.value.slice(0, state.cursor) + text + state.value.slice(state.cursor),
    cursor: state.cursor + text.length,
  }
}

/** Clean pasted content for a single-line field: strip terminal escapes, trim outer linebreaks, collapse inner linebreaks/tabs to spaces. */
function cleanPastedText(raw: string): string {
  return sanitizeTerminalText(raw)
    .replace(/^[\r\n]+|[\r\n]+$/g, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(new RegExp(CONTROL_CHAR_RE.source, 'g'), '')
}

/** Apply one keystroke, or return `undefined` if this field doesn't handle it (so the caller can fall through to its own bindings, e.g. Enter/Escape/Tab). */
export function miniTextFieldInput(state: MiniTextFieldState, data: string): MiniTextFieldState | undefined {
  if (data.startsWith(BRACKETED_PASTE_START) && data.endsWith(BRACKETED_PASTE_END)) {
    const pasted = cleanPastedText(data.slice(BRACKETED_PASTE_START.length, -BRACKETED_PASTE_END.length))
    return pasted === '' ? state : insertAtCursor(state, pasted)
  }
  if (matchesKey(data, Key.left) || matchesKey(data, Key.ctrl('b'))) return { ...state, cursor: Math.max(0, state.cursor - 1) }
  if (matchesKey(data, Key.right) || matchesKey(data, Key.ctrl('f'))) return { ...state, cursor: Math.min(state.value.length, state.cursor + 1) }
  if (matchesKey(data, Key.home) || matchesKey(data, Key.ctrl('a'))) return { ...state, cursor: 0 }
  if (matchesKey(data, Key.end) || matchesKey(data, Key.ctrl('e'))) return { ...state, cursor: state.value.length }
  if (matchesKey(data, Key.backspace)) {
    if (state.cursor === 0) return state
    return { value: state.value.slice(0, state.cursor - 1) + state.value.slice(state.cursor), cursor: state.cursor - 1 }
  }
  if (matchesKey(data, Key.delete) || matchesKey(data, Key.ctrl('d'))) {
    if (state.cursor >= state.value.length) return state
    return { value: state.value.slice(0, state.cursor) + state.value.slice(state.cursor + 1), cursor: state.cursor }
  }
  if (matchesKey(data, Key.ctrl('u'))) {
    return { value: state.value.slice(state.cursor), cursor: 0 }
  }
  if (matchesKey(data, Key.ctrl('k'))) {
    return { value: state.value.slice(0, state.cursor), cursor: state.cursor }
  }
  if (matchesKey(data, Key.ctrl('w'))) {
    const before = state.value.slice(0, state.cursor)
    const trimmed = before.replace(/\S+\s*$/, '')
    return { value: trimmed + state.value.slice(state.cursor), cursor: trimmed.length }
  }
  if (data.length > 0 && !CONTROL_CHAR_RE.test(data)) {
    return insertAtCursor(state, data)
  }
  return undefined
}

/** Render the field's text, optionally with an inverse-video cursor block at the cursor position. */
export function renderMiniTextField(state: MiniTextFieldState, cursorVisible: boolean, mask?: string): string {
  const display = mask === undefined ? state.value : mask.repeat(state.value.length)
  if (!cursorVisible) return display
  const before = display.slice(0, state.cursor)
  const at = display[state.cursor] ?? ' '
  const after = display.slice(state.cursor + 1)
  return `${before}\x1b[7m${at}\x1b[0m${after}`
}
