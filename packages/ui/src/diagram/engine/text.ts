/** The model's words made fit for a picture: short lines, no tags acted on, no stray characters. */

const WRAP = 36
const MOST_LINES = 8
const MOST_CHARS = 200

/** Control, direction and zero-width characters, and halves of a pair: none belong in a label. */
/* eslint-disable no-control-regex */
export const HIDDEN =
    /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff\ufffe\uffff]|\p{Surrogate}/gu
/* eslint-enable no-control-regex */

/** Formatting tags models put in labels. Every other tag stays as words. */
const FORMATTING = /<\/?(?:b|i|u|em|strong|code|sub|sup|small)>/gi

const NAMED: Record<string, string> = { quot: '"', amp: '&', lt: '<', gt: '>', nbsp: ' ' }

function entities(text: string): string {
    return text.replace(/#(quot|amp|lt|gt|nbsp|\d{1,6});/g, (whole, name: string) => {
        const code = Number(name)
        if (Number.isNaN(code)) return NAMED[name] ?? whole
        return code > 31 && code < 0x10ffff ? String.fromCodePoint(code) : ''
    })
}

export const unquote = (text: string): string => {
    const t = text.trim()
    const quoted = t.length > 1 && t.startsWith('"') && t.endsWith('"')
    const inner = quoted ? t.slice(1, -1) : t
    return inner.length > 1 && inner.startsWith('`') && inner.endsWith('`')
        ? inner.slice(1, -1)
        : inner
}

function wrap(line: string): string[] {
    const out: string[] = []
    let current = ''
    for (let word of line.split(/\s+/).filter(Boolean)) {
        while (word.length > WRAP) {
            if (current) out.push(current)
            current = ''
            out.push(word.slice(0, WRAP))
            word = word.slice(WRAP)
        }
        if (current && current.length + word.length >= WRAP) {
            out.push(current)
            current = word
        } else current = current ? `${current} ${word}` : word
    }
    if (current) out.push(current)
    return out
}

/** A label as the lines it is drawn on. */
export function label(text: string): string[] {
    const clean = entities(unquote(text.slice(0, MOST_CHARS * 2)).replace(/<br\s*\/?>|\\n/gi, '\n'))
        .replace(FORMATTING, '')
        .replace(HIDDEN, '')
    const lines = clean.slice(0, MOST_CHARS).split('\n').flatMap(wrap)
    if (clean.length > MOST_CHARS || lines.length > MOST_LINES)
        return [...lines.slice(0, MOST_LINES - 1), '…']
    return lines.length ? lines : ['']
}

/** An estimate of a line's width at the picture's text size; generous, so nothing overflows. */
export function widthOf(line: string): number {
    let width = 0
    for (const char of line) {
        if ("iljtfr.,:;|!'`()[] ".includes(char)) width += 5
        else if ('mwMW@%'.includes(char)) width += 12
        else if (char.charCodeAt(0) > 0x2e7f) width += 14
        else width += char >= 'A' && char <= 'Z' ? 9.5 : 8
    }
    return width
}

export const widest = (lines: readonly string[]): number =>
    lines.reduce((most, line) => Math.max(most, widthOf(line)), 0)
