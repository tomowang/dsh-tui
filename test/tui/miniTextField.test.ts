import { describe, expect, it } from 'vitest'
import { emptyMiniTextField, miniTextFieldInput } from '../../src/tui/miniTextField.js'

describe('miniTextFieldInput', () => {
  it('inserts printable ASCII and Unicode characters at the cursor', () => {
    let state = emptyMiniTextField('ab')
    state = miniTextFieldInput(state, '\x1b[D')! // Left
    state = miniTextFieldInput(state, '中')!
    expect(state).toEqual({ value: 'a中b', cursor: 2 })
  })

  it('accepts bracketed paste, strips escapes and outer newlines, and collapses inner linebreaks', () => {
    const base = emptyMiniTextField('key=')
    expect(miniTextFieldInput(base, '\x1b[200~sk-12345\r\n\x1b[201~')).toEqual({
      value: 'key=sk-12345',
      cursor: 12,
    })

    const multi = emptyMiniTextField()
    expect(miniTextFieldInput(multi, '\x1b[200~\x1b[31mhello\x1b[0m\nworld\n\x1b[201~')).toEqual({
      value: 'hello world',
      cursor: 11,
    })

    // Empty / whitespace-only-newline paste is consumed as a no-op instead of falling through.
    expect(miniTextFieldInput(base, '\x1b[200~\r\n\x1b[201~')).toBe(base)
  })

  it('ignores unhandled C0/DEL/C1 control characters instead of inserting them into the buffer', () => {
    const state = emptyMiniTextField('abc')
    expect(miniTextFieldInput(state, '\x03')).toBeUndefined() // Ctrl+C
    expect(miniTextFieldInput(state, '\x18')).toBeUndefined() // Ctrl+X
    expect(miniTextFieldInput(state, '\x00')).toBeUndefined() // NUL
    expect(miniTextFieldInput(state, '\x9b')).toBeUndefined() // C1 CSI
    expect(miniTextFieldInput(state, '\r')).toBeUndefined()
    expect(miniTextFieldInput(state, '\t')).toBeUndefined()
  })

  it('supports Ctrl+U, Ctrl+K, Ctrl+W, Ctrl+B, Ctrl+F, and Ctrl+D editing shortcuts', () => {
    let state = emptyMiniTextField('hello world foo')
    state = miniTextFieldInput(state, '\x17')! // Ctrl+W kills "foo"
    expect(state).toEqual({ value: 'hello world ', cursor: 12 })

    state = miniTextFieldInput(state, '\x02')! // Ctrl+B
    expect(state.cursor).toBe(11)
    state = miniTextFieldInput(state, '\x06')! // Ctrl+F
    expect(state.cursor).toBe(12)

    state = miniTextFieldInput(emptyMiniTextField('hello world'), '\x01')! // Ctrl+A
    state = miniTextFieldInput(state, '\x04')! // Ctrl+D
    expect(state).toEqual({ value: 'ello world', cursor: 0 })

    state = { value: 'hello world', cursor: 5 }
    expect(miniTextFieldInput(state, '\x15')).toEqual({ value: ' world', cursor: 0 }) // Ctrl+U
    expect(miniTextFieldInput(state, '\x0b')).toEqual({ value: 'hello', cursor: 5 }) // Ctrl+K
  })
})
