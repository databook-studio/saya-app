/** A plain number, signed or not: a spreadsheet reads it as that number and nothing more. */
const NUMBER = /^[+-]?((\d{1,3}(,\d{3})+|\d+)(\.\d+)?|\.\d+)([eE][+-]?\d+)?%?$/
/** What a spreadsheet may take for the start of a formula, full-width forms included. */
const FORMULA = /^[=+\-@＝＋－＠]/
// eslint-disable-next-line no-control-regex
const LEADING_CONTROL = /^[\u0000-\u001f\u007f]/
// eslint-disable-next-line no-control-regex
const UNWANTED = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g
/** Some spreadsheets split on these, so what follows one can become a cell of its own. */
const SPLITS = /([;\t\r\n])/

const runs = (text: string) => {
    const start = text.trim()
    return FORMULA.test(start) && !NUMBER.test(start)
}

/** An apostrophe in front makes a spreadsheet read the rest as text. */
function guard(value: string): string {
    const parts = value
        .replace(UNWANTED, '')
        .split(SPLITS)
        .map(part => (runs(part) ? `'${part}` : part))
    const joined = parts.join('')
    return LEADING_CONTROL.test(value) && !joined.startsWith("'") ? `'${joined}` : joined
}

function field(value: string): string {
    const text = guard(value)
    return /[",;\r\n]|^\s|\s$/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/**
 * A table as CSV for a spreadsheet: a byte order mark so it is read as UTF-8, CRLF row ends,
 * RFC 4180 quoting, and no cell that could run as a formula.
 */
export function toCsv(rows: readonly (readonly string[])[]): string {
    return `\uFEFF${rows.map(row => `${row.map(field).join(',')}\r\n`).join('')}`
}
