import { describe, expect, it } from 'vitest'
import { commandInsert, hintFor, suggestCommands } from './slash'

const commands = [
    { name: 'help', description: 'The command list' },
    { name: '/model', description: 'Switch', inputHint: 'model name' },
]

describe('slash palette', () => {
    it('suggests only while the draft is one slash word, filtered as you type', () => {
        expect(suggestCommands('/', commands)).toHaveLength(2)
        expect(suggestCommands('/mo', commands).map(c => c.description)).toEqual(['Switch'])
        expect(suggestCommands('/model x', commands)).toEqual([])
        expect(suggestCommands('hi /mo', commands)).toEqual([])
    })

    it('inserts the bare name and a space', () => {
        expect(commandInsert(commands[1]!)).toBe('/model ')
    })

    it('hints what to type next once the command is inserted', () => {
        expect(hintFor('/model ', commands)).toBe('model name')
        expect(hintFor('/model x', commands)).toBeUndefined()
        expect(hintFor('/help ', commands)).toBeUndefined()
    })
})
