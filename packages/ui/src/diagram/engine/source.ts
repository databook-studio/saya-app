/** The source as the lines a parser reads: no front matter, directives or comments. */
import { LIMITS, refuse } from './model'

/** `%%{ … }%%` blocks configure a renderer. Nothing here takes configuration from the text. */
function withoutDirectives(text: string): string {
    let out = ''
    let from = 0
    for (;;) {
        const open = text.indexOf('%%{', from)
        const close = open < 0 ? -1 : text.indexOf('}%%', open + 3)
        if (close < 0) return out + text.slice(from)
        out += text.slice(from, open)
        from = close + 3
    }
}

export function sourceLines(source: string): string[] {
    if (source.length > LIMITS.source) refuse('large')
    let lines = withoutDirectives(source.replace(/\r\n?/g, '\n')).split('\n')
    if (lines.length > LIMITS.lines + 20) refuse('large')
    if (lines[0]?.trim() === '---') {
        const end = lines.findIndex((line, i) => i > 0 && line.trim() === '---')
        if (end > 0) lines = lines.slice(end + 1)
    }
    // Runs of space are one space: patterns with several `\s+` would try every split of them.
    lines = lines
        .map(line => line.replace(/\s+/g, ' ').trim())
        .filter(line => line && !line.startsWith('%%'))
    if (lines.length > LIMITS.lines || lines.some(line => line.length > LIMITS.line))
        refuse('large')
    return lines
}

/** `name { a }` on one line, as the three lines a block parser reads. */
export const opened = (lines: string[]): string[] =>
    lines.flatMap(line => {
        const at = line.indexOf('{')
        // Not the `o{` of a relationship, whose words may also end in `}`.
        const named = at > 0 && !/[|}]|--|\.\./.test(line.slice(0, at))
        const whole = named && line.endsWith('}') && line.slice(at + 1, -1).trim()
        return whole ? [line.slice(0, at + 1).trim(), whole, '}'] : [line]
    })
