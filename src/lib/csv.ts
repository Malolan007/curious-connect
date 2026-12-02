export interface CsvColumn { key: string; header: string }

/**
 * Text that a spreadsheet could run as a formula (starts with = + - @ tab or CR) gets a leading apostrophe.
 * Real numbers are left alone so negative values still sort and sum.
 */
export function neutralise(cell: string): string {
  return /^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  const text = neutralise(String(value))
  // RFC 4180: quote when the cell holds a comma, a quote or a line break; double any quotes inside.
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** Builds CSV text (CRLF line endings, header row first). Headers are fixed strings, not user data. */
export function toCsv(rows: Array<Record<string, unknown>>, columns: CsvColumn[]): string {
  const lines = [columns.map((c) => formatCell(c.header)).join(',')]
  for (const row of rows) lines.push(columns.map((c) => formatCell(row[c.key])).join(','))
  return lines.join('\r\n') + '\r\n'
}

/** Saves text as a file in the browser. A UTF-8 byte order mark makes Excel read accents and emoji correctly. */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
