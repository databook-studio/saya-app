import { describe, expect, it } from 'vitest'
import { render } from './render'
import { LIMITS } from './model'

const drawn = (source: string) => {
    const result = render(source, 'light')
    if (!result.ok) throw new Error(`not drawn: ${result.why}`)
    return result
}
/** The words in the picture, in order. */
const words = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(m => m[1])
const refused = (source: string) => {
    const result = render(source, 'light')
    return result.ok ? 'drawn' : result.why
}
/** Nothing in a picture can run, load or link. */
const inert = (svg: string) => {
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true)
    const tags = new Set([...svg.matchAll(/<([a-zA-Z]+)/g)].map(m => m[1]))
    for (const tag of tags) expect(['svg', 'g', 'rect', 'path', 'ellipse', 'text']).toContain(tag)
    const names = new Set([...svg.matchAll(/ ([a-zA-Z-:]+)="/g)].map(m => m[1]))
    for (const name of names) expect(name).not.toMatch(/^on|href|^style$|^src$|^xlink/)
    expect(svg).not.toMatch(/url\(|@import|javascript:(?![^<>]*<\/text>)/)
}

const FLOW = `flowchart TD
    A[Start] --> B{Is it ok?}
    B -->|yes| C[(Store)]
    B -. no .-> A
    subgraph one [Later]
      C ==> D((End)) & E([Stop])
    end`

const SEQUENCE = `sequenceDiagram
    autonumber
    participant A as Alice
    actor B as Bob
    A->>+B: Hello
    alt fine
      B-->>-A: Yes
    else
      Note over A,B: Silence
    end`

const STATE = `stateDiagram-v2
    [*] --> Idle
    Idle --> Busy : job
    state Busy {
      [*] --> Running
    }
    Busy --> [*]`

const CLASS = `classDiagram
    class Animal {
      +String name
      +eat() void
    }
    Animal <|-- Dog : is a
    Animal "1" --> "many" Food`

const ER = `erDiagram
    CUSTOMER ||--o{ ORDER : places
    ORDER {
      int id PK
      string status
    }`

describe('drawing the kinds models write', () => {
    it.each([
        ['Flowchart', FLOW, ['Start', 'Is it ok?', 'Store', 'End', 'Stop', 'Later', 'yes', 'no']],
        ['Sequence diagram', SEQUENCE, ['Alice', 'Bob', 'Silence', 'alt [fine]', '1. Hello']],
        ['State diagram', STATE, ['Idle', 'Busy', 'Running', 'job']],
        ['Class diagram', CLASS, ['Animal', '+String name', '+eat() void', 'Dog', 'is a', 'many']],
        ['ER diagram', ER, ['CUSTOMER', 'ORDER', 'places', 'int id PK']],
    ])('draws a %s', (kind, source, expected) => {
        const picture = drawn(source)
        expect(picture.kind).toBe(kind)
        for (const word of expected) expect(words(picture.svg)).toContain(word)
        expect(picture.width).toBeGreaterThan(50)
        expect(picture.height).toBeGreaterThan(50)
        expect(picture.svg).not.toMatch(/NaN|undefined|Infinity/)
        inert(picture.svg)
    })

    it('reads a class or entity body written on one line', () => {
        const pictures = ['classDiagram\n class A { +x int }', 'erDiagram\n A { int x }'].map(drawn)
        expect(words(pictures[0]!.svg)).toContain('+x int')
        expect(words(pictures[1]!.svg)).toContain('int x')
        expect(words(drawn('erDiagram\n A ||--o{ B : {set}').svg)).toContain('{set}')
    })

    it('takes chains, text on a link, line breaks and formatting tags', () => {
        const picture = drawn(
            'graph LR; A[one<br/>two] -- then --> B["<b>bold</b> #quot;q#quot;"] --> C'
        )
        expect(words(picture.svg)).toEqual(
            expect.arrayContaining(['one', 'two', 'then', 'bold &quot;q&quot;', 'C'])
        )
    })

    it('draws the dark theme in other colours', () => {
        const [light, dark] = (['light', 'dark'] as const).map(t => render(FLOW, t))
        expect(light?.ok && dark?.ok && light.svg !== dark.svg).toBe(true)
    })

    it('does not draw what it does not know', () => {
        expect(refused('gantt\n title x')).toBe('kind')
        expect(refused('pie\n "a": 1')).toBe('kind')
        expect(refused('')).toBe('kind')
        expect(refused('graph TD\n A[never closed')).toBe('syntax')
        expect(refused('graph TD\n A --> ')).toBe('syntax')
        expect(refused('sequenceDiagram\n this is prose')).toBe('syntax')
        expect(refused('graph TD')).toBe('syntax')
    })
})

describe('hostile source', () => {
    it('writes HTML in labels as words', () => {
        const picture = drawn(
            'graph TD\n A["<img src=x onerror=alert(1)>"] --> B["</text><script>x()</script>"]'
        )
        inert(picture.svg)
        expect(picture.svg).not.toMatch(/<(img|script)/)
        expect(picture.svg).toContain('&lt;script&gt;')
    })

    it('draws no link and runs no click', () => {
        const picture = drawn(
            'graph TD\n A --> B\n click A href "javascript:alert(1)"\n click B call alert()\n linkStyle 0 stroke:url(http://x.invalid)'
        )
        inert(picture.svg)
        expect(picture.svg).not.toMatch(/alert|x\.invalid/)
    })

    it('ignores styles, directives and front matter', () => {
        const plain = drawn('graph TD\n A --> B').svg
        for (const source of [
            'graph TD\n A --> B\n style A fill:url(http://x.invalid/a),stroke:expression(1)\n classDef k fill:red;background:url(x)\n class A k',
            '%%{init: {"securityLevel":"loose","htmlLabels":true,"theme":"forest"}}%%\ngraph TD\n A --> B',
            '---\nconfig:\n  securityLevel: loose\n  themeCSS: "@import url(x)"\n---\ngraph TD\n A:::evil --> B',
        ])
            expect(drawn(source).svg).toBe(plain)
    })

    it('treats prototype keys as names like any other', () => {
        const source =
            'graph TD\n __proto__[a] --> constructor[b]\n constructor --> toString[c]\n subgraph hasOwnProperty\n  valueOf[d]\n end'
        expect(words(drawn(source).svg)).toEqual(expect.arrayContaining(['a', 'b', 'c', 'd']))
        drawn('erDiagram\n __proto__ ||--|| constructor : x')
        drawn('sequenceDiagram\n __proto__->>constructor: x')
        expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    })

    it('leaves out characters a picture cannot hold', () => {
        const picture = drawn('graph TD\n A["a\u0000b\u202ec\ud800d"]')
        expect(words(picture.svg)).toEqual(['abcd'])
    })

    const many = (n: number, line: (i: number) => string) =>
        Array.from({ length: n }, (_, i) => line(i)).join('\n')
    const fan = Array.from({ length: 60 }, (_, i) => `n${i}`).join(' & ')

    it.each([
        ['too long a source', `graph TD\n A["${'x'.repeat(LIMITS.source)}"]`],
        ['too many lines', `graph TD\n${many(LIMITS.lines + 1, () => 'A')}`],
        ['too many nodes', `graph TD\n${many(LIMITS.nodes + 1, i => `n${i}`)}`],
        ['links that multiply', `graph TD\n ${fan} --> ${fan}`],
        ['too many participants', `sequenceDiagram\n${many(40, i => `p${i}->>q: x`)}`],
        ['too many messages', `sequenceDiagram\n${many(400, () => 'a->>b: x')}`],
        ['too many members', `classDiagram\n class A {\n${many(100, i => `+m${i}`)}\n }`],
        ['too many attributes', `erDiagram\n A {\n${many(100, i => `int m${i}`)}\n }`],
    ])('refuses %s', (_, source) => {
        expect(refused(source)).toBe('large')
    })

    it('answers quickly on lines made to make a pattern try every way', () => {
        const started = performance.now()
        for (const source of [
            `graph TD\n A -- ${' '.repeat(1900)}x`,
            `graph TD\n ${'a-'.repeat(900)}!`,
            `graph TD\n A${'['.repeat(1900)}`,
            `classDiagram\n ${'a '.repeat(900)}`,
            `erDiagram\n ${'a|'.repeat(900)}`,
            `sequenceDiagram\n ${'a-'.repeat(900)}`,
            `stateDiagram\n ${'a '.repeat(900)}`,
            '%%{'.repeat(5000),
        ])
            render(source, 'light')
        expect(performance.now() - started).toBeLessThan(1000)
    })
})
