// What the third-party notices say, apart from how the packages are found.
import { createHash } from 'node:crypto'

const COPYLEFT = /^(A?GPL|LGPL|MPL|EPL|CDDL|EUPL|OSL|CC-BY-SA)/

/** True when no choice the licence expression offers is free of a copyleft licence. */
export function isCopyleft(expression) {
    // "A/B" is the old way of writing "A OR B"; a WITH exception only adds permissions.
    const words = String(expression)
        .replaceAll('/', ' OR ')
        .replace(/ WITH [\w.-]+/g, '')
        .match(/\(|\)|[^\s()]+/g)
    let at = 0
    const either = () => {
        let flagged = both()
        while (words[at] === 'OR') {
            at++
            flagged = both() && flagged
        }
        return flagged
    }
    const both = () => {
        let flagged = one()
        while (words[at] === 'AND') {
            at++
            flagged = one() || flagged
        }
        return flagged
    }
    const one = () => {
        const word = words[at++]
        if (word !== '(') return COPYLEFT.test(word)
        const inner = either()
        at++
        return inner
    }
    return words ? either() : false
}

const tidy = text => text.replace(/\r\n?/g, '\n').trim()

export function render({ inputs, groups }) {
    const label = e => `${e.name} ${e.version}`
    const line = e =>
        `${label(e)}: ${e.license}` +
        (e.texts.length ? '' : ' (no licence file in the package)') +
        (e.texts.length || !e.authors.length ? '' : ` by ${e.authors.join(', ')}`)
    const all = groups.flatMap(g => g.entries)
    const flagged = all.filter(e => isCopyleft(e.license))
    // Keyed without its spacing: many copies of one licence differ only in line wrapping.
    const covers = new Map()
    for (const e of all) {
        for (const text of e.texts.map(tidy)) {
            const key = text.replace(/\s+/g, ' ')
            const found = covers.get(key) ?? { text, names: new Set() }
            covers.set(key, found)
            found.names.add(label(e))
        }
    }
    const rule = '-'.repeat(72)
    return [
        'Third-party notices',
        'SAYA includes the software listed here. Each part stays under its own licence.',
        inputs,
        '',
        'Copyleft licences',
        ...(flagged.length
            ? flagged.flatMap(e => [line(e), ...(e.source ? [`  source: ${e.source}`] : [])])
            : ['None.']),
        ...groups.flatMap(g => ['', g.title, ...g.entries.map(line)]),
        '',
        'Licence texts',
        ...[...covers.values()].flatMap(({ text, names }) => [
            rule,
            `Applies to: ${[...names].join(', ')}`,
            '',
            text,
        ]),
        '',
    ].join('\n')
}

/** One line naming what the list was made from, so a test can tell when it is out of date. */
export function inputsLine(read) {
    const hash = path =>
        createHash('sha256').update(read(path).replace(/\r\n/g, '\n')).digest('hex').slice(0, 16)
    const { commit } = JSON.parse(read('engine.lock'))
    return (
        `Inputs: package-lock.json ${hash('package-lock.json')}, ` +
        `Cargo.lock ${hash('apps/desktop/src-tauri/Cargo.lock')}, engine ${commit}`
    )
}
