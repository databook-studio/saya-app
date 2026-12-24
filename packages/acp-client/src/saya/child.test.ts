import { describe, expect, it } from 'vitest'
import { CHILD_SESSION_METHOD, parseChildSession } from './child'

const base = {
    sessionId: 'p',
    parentSessionId: 'p',
    childSessionId: 'c',
    title: 'look around',
    status: 'running',
}

describe('child session notification', () => {
    it('names the method', () => {
        expect(CHILD_SESSION_METHOD).toBe('_saya/childSession')
    })

    it('reads a running helper', () => {
        expect(parseChildSession(base)).toEqual({
            parentSessionId: 'p',
            childSessionId: 'c',
            title: 'look around',
            status: 'running',
        })
    })

    it('reads the summary of a finished helper', () => {
        expect(parseChildSession({ ...base, status: 'done', summary: 'found it' })).toMatchObject({
            status: 'done',
            summary: 'found it',
        })
    })

    it.each(['failed', 'cancelled'])('accepts %s', status => {
        expect(parseChildSession({ ...base, status })?.status).toBe(status)
    })

    it('ignores a notice it cannot use instead of throwing', () => {
        expect(parseChildSession(null)).toBeUndefined()
        expect(parseChildSession({ ...base, status: 'paused' })).toBeUndefined()
        expect(parseChildSession({ ...base, childSessionId: 7 })).toBeUndefined()
        expect(parseChildSession({ ...base, parentSessionId: undefined })).toBeUndefined()
    })
    it('reads the worker fields a team engine adds, and none of them when absent', () => {
        expect(
            parseChildSession({
                ...base,
                background: true,
                label: 'backend',
                profile: 'fast',
                provider: 'openai',
                model: 'gpt-x-mini',
                agentType: 'general',
                skills: ['review', 3],
                allowWrite: true,
            })
        ).toEqual({
            parentSessionId: 'p',
            childSessionId: 'c',
            title: 'look around',
            status: 'running',
            background: true,
            label: 'backend',
            profile: 'fast',
            provider: 'openai',
            model: 'gpt-x-mini',
            agentType: 'general',
            skills: ['review'],
            allowWrite: true,
        })
        const plain = parseChildSession(base)
        expect(plain).not.toHaveProperty('background')
        expect(plain).not.toHaveProperty('skills')
    })
})
