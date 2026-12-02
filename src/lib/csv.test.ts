import { describe, expect, it } from 'vitest'
import { neutralise, toCsv } from './csv'

const cols = [{ key: 'a', header: 'A' }, { key: 'b', header: 'B' }]

describe('toCsv', () => {
  it('writes a header, CRLF line endings and a trailing newline', () => {
    expect(toCsv([{ a: 'x', b: 'y' }], cols)).toBe('A,B\r\nx,y\r\n')
  })

  it('quotes cells with commas, quotes and line breaks, doubling inner quotes', () => {
    const csv = toCsv([{ a: 'one, two', b: 'say "hi"\nnow' }], cols)
    expect(csv).toBe('A,B\r\n"one, two","say ""hi""\nnow"\r\n')
  })

  it('writes empty cells for null and undefined, and plain values for numbers and booleans', () => {
    expect(toCsv([{ a: null, b: undefined }, { a: 3.5, b: true }], cols)).toBe('A,B\r\n,\r\n3.5,true\r\n')
  })

  it('keeps real negative numbers as numbers', () => {
    expect(toCsv([{ a: -4, b: 0 }], cols)).toBe('A,B\r\n-4,0\r\n')
  })

  it('only reads the listed columns, in order', () => {
    expect(toCsv([{ a: '1', b: '2', secret: 'no' }], [cols[1], cols[0]])).toBe('B,A\r\n2,1\r\n')
  })
})

describe('formula protection', () => {
  it.each(['=1+1', '+SUM(A1)', '-2+3', '@cmd', '\tTAB', '\rCR'])('prefixes %j', (cell) => {
    expect(neutralise(cell)).toBe(`'${cell}`)
  })

  it('leaves ordinary text alone', () => {
    expect(neutralise('Hello = world')).toBe('Hello = world')
    expect(neutralise('')).toBe('')
  })

  it('applies to string cells in the output, including quoted ones', () => {
    const csv = toCsv([{ a: '=HYPERLINK("http://x","y")', b: '+1,2' }], cols)
    expect(csv).toBe(`A,B\r\n"'=HYPERLINK(""http://x"",""y"")","'+1,2"\r\n`)
  })

  it('treats a numeric string as text and neutralises a leading minus', () => {
    expect(toCsv([{ a: '-5', b: '5' }], cols)).toBe("A,B\r\n'-5,5\r\n")
  })
})
