/** Limits on work done for untrusted text: longer or more formulas than this stay as words. */
export const MAX_TEX = 2000
export const MAX_FORMULAS = 200
const MAX_SINGLE_DOLLAR = 500
const MAX_SOURCE = 200_000

export interface Formula {
    start: number
    end: number
    tex: string
    display: boolean
}

/** A `bare` address stops a formula that starts inside it, not one that has it as an argument. */
export type Range = readonly [from: number, to: number, bare?: boolean]

const BLANK_LINE = /\n[ \t]*(?:>[ \t]*)*\n/
/** Two words side by side, once TeX's own names and quoted text are gone, is a sentence. */
const prose = (tex: string) =>
    /[A-Za-z]{2,}\s+[A-Za-z]{2,}/.test(
        tex.replace(/\\(text\w*|mbox|operatorname)\{[^}]*\}/g, '').replace(/\\[A-Za-z]+/g, '')
    )

/** The next `close` that is not escaped, no further than a formula may reach. */
function closing(source: string, close: string, from: number): number {
    const reach = source.slice(0, from + MAX_TEX + close.length)
    for (let at = reach.indexOf(close, from); at >= 0; at = reach.indexOf(close, at + 1)) {
        let slashes = 0
        while (source[at - 1 - slashes] === '\\') slashes++
        if (slashes % 2 === 0) return at
    }
    return -1
}

/**
 * `$…$` is also how money is written, so it counts only when the dollars hug the formula, the
 * closing one is not followed by a letter or digit, and what is between does not read as words.
 */
function singleDollar(source: string, start: number): number {
    if (!source[start + 1] || /[\s$]/.test(source[start + 1]!)) return -1
    const limit = Math.min(source.length, start + MAX_SINGLE_DOLLAR)
    for (let at = start + 1; at < limit; at++) {
        if (source[at] === '\n') return -1
        if (source[at] === '\\') at++
        else if (source[at] === '$') {
            const fits = !/\s/.test(source[at - 1]!) && !/[\p{L}\p{N}$]/u.test(source[at + 1] ?? '')
            return fits && !prose(source.slice(start + 1, at)) ? at : -1
        }
    }
    return -1
}

/** Where the formulas are in Markdown source, outside the `skip` ranges (code and addresses). */
export function findMath(source: string, skip: readonly Range[]): Formula[] {
    const found: Formula[] = []
    if (source.length > MAX_SOURCE) return found
    const ranges = [...skip].sort((a, b) => a[0] - b[0])
    let next = 0
    const take = (start: number, open: number, at: number, close: number, display: boolean) => {
        const end = at + close
        let tex = source.slice(start + open, at)
        if (!tex.trim() || tex.length > MAX_TEX || BLANK_LINE.test(tex)) return false
        if (ranges.some(([from, to, bare]) => !bare && from < end && to > start)) return false
        // In a quoted block every line carries the quote's marker.
        const line = source.slice(source.lastIndexOf('\n', start) + 1, start)
        if (/^[ \t]*>/.test(line)) tex = tex.replace(/\n[ \t]*(?:>[ \t]?)+/g, '\n')
        found.push({ start, end, tex, display })
        return true
    }
    for (let i = 0; i < source.length && found.length < MAX_FORMULAS;) {
        while (next < ranges.length && ranges[next]![1] <= i) next++
        const range = ranges[next]
        if (range && range[0] <= i) {
            i = range[1]
            continue
        }
        const pair = source.slice(i, i + 2)
        if (pair === '\\(' || pair === '\\[') {
            const at = closing(source, pair === '\\(' ? '\\)' : '\\]', i + 2)
            i = at >= 0 && take(i, 2, at, 2, pair === '\\[') ? at + 2 : i + 2
        } else if (source[i] === '\\') i += 2
        else if (pair === '$$') {
            const at = closing(source, '$$', i + 2)
            i = at >= 0 && take(i, 2, at, 2, true) ? at + 2 : i + 2
        } else if (source[i] === '$') {
            const at = singleDollar(source, i)
            i = at >= 0 && take(i, 1, at, 1, false) ? at + 1 : i + 1
        } else i++
    }
    return found
}
