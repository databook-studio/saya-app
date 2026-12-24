import { describe, expect, it } from 'vitest'
import { parseSessionDetails } from './session-details'

const base = { instructionFiles: [], skills: [], memory: { enabled: false, mode: 'off' } }

describe('session details hooks', () => {
    it('reads the hooks the user configured, with their source', () => {
        const details = parseSessionDetails({
            ...base,
            hooks: [
                { event: 'PreToolUse', matcher: 'shell', command: 'lint.sh', source: 'user' },
                { event: 'Stop', command: './notify', source: 'project' },
            ],
        })
        expect(details.hooks).toEqual([
            { event: 'PreToolUse', matcher: 'shell', command: 'lint.sh', source: 'user' },
            { event: 'Stop', command: './notify', source: 'project' },
        ])
    })

    it('leaves hooks out when the engine omitted them', () => {
        expect(parseSessionDetails(base).hooks).toBeUndefined()
    })

    it('keeps at most 50 hooks and cuts a command to 200 characters', () => {
        const many = Array.from({ length: 60 }, (_, i) => ({
            event: 'Stop',
            command: 'x'.repeat(i === 0 ? 500 : 5),
            source: 'user',
        }))
        const hooks = parseSessionDetails({ ...base, hooks: many }).hooks ?? []
        expect(hooks).toHaveLength(50)
        expect(hooks[0]?.command).toHaveLength(200)
    })

    it('treats an unknown source as the user level, never as the project', () => {
        const hooks =
            parseSessionDetails({
                ...base,
                hooks: [{ event: 'Stop', command: 'a', source: 'elsewhere' }],
            }).hooks ?? []
        expect(hooks[0]?.source).toBe('user')
    })
})
