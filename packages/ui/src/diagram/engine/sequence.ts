/** `sequenceDiagram` read into participants and the events down the page. */
import { LIMITS, refuse } from './model'
import { label } from './text'

export type Head = 'arrow' | 'open' | 'cross' | 'none'

export type Event =
    | {
          type: 'message'
          from: number
          to: number
          text: string[]
          dashed: boolean
          head: Head
      }
    | { type: 'note'; from: number; to: number; side: 'over' | 'left' | 'right'; text: string[] }
    | { type: 'open'; word: string; text: string }
    | { type: 'divide'; word: string; text: string }
    | { type: 'close' }
    | { type: 'active'; who: number; on: boolean }

export interface Sequence {
    title: string[]
    names: string[][]
    events: Event[]
}

const IGNORED = /^(links?|properties|details|accTitle|accDescr|create\s|destroy\s)\b/
const MESSAGE = /^([^-<>:]+?)\s*(--?>>|--?>|--?x|--?\))\s*([+-])?\s*([^:]+?)\s*:(.*)$/
const OPENS = /^(loop|alt|opt|par|critical|break|rect)\b\s*(.*)$/
const DIVIDES = /^(else|and|option)\b\s*(.*)$/

export function sequence(lines: string[]): Sequence {
    const found: Sequence = { title: [], names: [], events: [] }
    const index = new Map<string, number>()
    /** What each `end` closes: a drawn block, or a `box` around participants, which is not. */
    const blocks: boolean[] = []
    let numbered = false
    let count = 0
    const who = (raw: string): number => {
        const id = raw.trim()
        let at = index.get(id)
        if (at === undefined) {
            if (found.names.length >= LIMITS.participants) refuse('large')
            at = found.names.push(label(id)) - 1
            index.set(id, at)
        }
        return at
    }
    const add = (event: Event) => {
        if (found.events.length >= LIMITS.events) refuse('large')
        found.events.push(event)
    }
    for (const line of lines.slice(1).flatMap(l => (l.includes('#') ? [l] : l.split(';')))) {
        const text = line.trim()
        const message = MESSAGE.exec(text)
        const named = /^(?:participant|actor)\s+(.+?)(?:\s+as\s+(.+))?$/.exec(text)
        const note = /^note\s+(over|left of|right of)\s+([^:]+):(.*)$/i.exec(text)
        const active = /^(activate|deactivate)\s+(.+)$/.exec(text)
        const opens = OPENS.exec(text)
        const divides = DIVIDES.exec(text)
        if (!text || IGNORED.test(text)) continue
        else if (/^autonumber\b/.test(text)) numbered = true
        else if (/^title\b/.test(text)) found.title = label(text.replace(/^title\s*:?/, ''))
        else if (named) {
            const at = who(named[1]!)
            if (named[2]) found.names[at] = label(named[2])
        } else if (note) {
            const [a, b] = note[2]!.split(',')
            const from = who(a!)
            const side = note[1]!.toLowerCase().split(' ')[0] as 'over' | 'left' | 'right'
            add({ type: 'note', side, from, to: b ? who(b) : from, text: label(note[3]!) })
        } else if (active)
            add({ type: 'active', who: who(active[2]!), on: active[1] === 'activate' })
        else if (/^box\b/.test(text)) blocks.push(false)
        else if (opens) {
            blocks.push(true)
            // A `rect` only tints: its colour is the source's to name, and is not used.
            const word = opens[1]!
            add({ type: 'open', word, text: word === 'rect' ? '' : label(opens[2]!).join(' ') })
        } else if (divides)
            add({ type: 'divide', word: divides[1]!, text: label(divides[2]!).join(' ') })
        else if (text === 'end') {
            const drawn = blocks.pop() ?? refuse('syntax')
            if (drawn) add({ type: 'close' })
        } else if (message) {
            const [, a, arrow, mark, b, words] = message
            const from = who(a!)
            const to = who(b!)
            const said = label(words!)
            if (numbered) said[0] = `${++count}. ${said[0]}`
            const head: Head = arrow!.endsWith('>>')
                ? 'arrow'
                : arrow!.endsWith('x')
                  ? 'cross'
                  : arrow!.endsWith(')')
                    ? 'open'
                    : 'none'
            add({ type: 'message', from, to, text: said, dashed: arrow!.startsWith('--'), head })
            if (mark === '+') add({ type: 'active', who: to, on: true })
            if (mark === '-') add({ type: 'active', who: from, on: false })
        } else refuse('syntax')
    }
    if (found.names.length === 0) refuse('syntax')
    return found
}
