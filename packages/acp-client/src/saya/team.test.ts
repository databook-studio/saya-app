import { describe, expect, it } from 'vitest'
import {
    parseTeamList,
    parseTeamMessages,
    parseTeamUpdate,
    parseWorker,
    parseWorkerRef,
} from './team'

const full = {
    id: 'c1',
    label: 'backend',
    profile: 'fast',
    provider: 'openai',
    model: 'gpt-x-mini',
    agentType: 'general',
    skills: ['review', 'tidy'],
    allowWrite: true,
    background: true,
    status: 'waiting_approval',
    step: 'Editing src/a.ts',
    files: ['src/a.ts', 'src/b.ts'],
    elapsedMs: 4200,
    tokens: { input: 1200, output: 300 },
    hasChanges: true,
}

describe('parseWorker: seq', () => {
    it('reads the per-session sequence number when it is a number', () => {
        expect(parseWorker({ id: 'c1', status: 'running', seq: 7 })?.seq).toBe(7)
        expect(parseWorker({ id: 'c1', status: 'running', seq: 'x' })?.seq).toBeUndefined()
        expect(parseWorker({ id: 'c1', status: 'running' })?.seq).toBeUndefined()
    })
})

describe('parseWorker', () => {
    it('reads every field of a version 2 worker', () => {
        expect(parseWorker(full)).toEqual(full)
    })

    it('reads a bare worker: only an id and a status are required', () => {
        expect(parseWorker({ id: 'c1', status: 'running' })).toEqual({
            id: 'c1',
            label: '',
            skills: [],
            allowWrite: false,
            background: true,
            status: 'running',
            files: [],
        })
    })

    it('drops a worker with an unknown status or no id', () => {
        expect(parseWorker({ ...full, status: 'sleeping' })).toBeUndefined()
        expect(parseWorker({ ...full, id: 7 })).toBeUndefined()
        expect(parseWorker('x')).toBeUndefined()
    })

    it('bounds the step to 120 characters and the files to 20', () => {
        const w = parseWorker({
            ...full,
            step: 'x'.repeat(500),
            files: Array.from({ length: 40 }, (_, i) => `f${i}`),
        })
        expect(w?.step).toHaveLength(120)
        expect(w?.files).toHaveLength(20)
    })

    it('ignores fields of the wrong type instead of throwing', () => {
        const w = parseWorker({ ...full, skills: 'review', files: [1, 'a'], tokens: 5, step: 3 })
        expect(w).toMatchObject({ skills: [], files: ['a'] })
        expect(w).not.toHaveProperty('tokens')
        expect(w).not.toHaveProperty('step')
    })
})

describe('team lists, messages and live updates', () => {
    it('reads a list and skips what it cannot use', () => {
        const list = parseTeamList('_saya/team/list', { workers: [full, { id: 1 }] })
        expect(list.map(w => w.id)).toEqual(['c1'])
    })

    it('rejects a list answer that is not an object with workers', () => {
        expect(() => parseTeamList('_saya/team/list', {})).toThrow(/workers/)
    })

    it('reads messages, newest last, dropping malformed ones', () => {
        const at = '2026-12-15T10:00:00Z'
        const messages = parseTeamMessages('_saya/team/messages', {
            messages: [
                { id: 'm1', from: 'lead', to: 'c1', text: 'go', at },
                { id: 'm2', from: 'user', to: 'c1' },
                { id: 'm3', from: 'c1', to: 'lead', text: 'done', at },
            ],
        })
        expect(messages.map(m => m.id)).toEqual(['m1', 'm3'])
    })

    it('reads a live worker update and a live message from _meta.saya.team', () => {
        expect(parseTeamUpdate({ saya: { team: { worker: full } } })).toEqual({ worker: full })
        const message = { id: 'm1', from: 'user', to: 'c1', text: 'hi', at: 't' }
        expect(parseTeamUpdate({ saya: { team: { message } } })).toEqual({ message })
        expect(parseTeamUpdate({ saya: { team: {} } })).toBeUndefined()
        expect(parseTeamUpdate({ saya: {} })).toBeUndefined()
        expect(parseTeamUpdate(undefined)).toBeUndefined()
    })

    it('reads the worker a permission request names', () => {
        expect(parseWorkerRef({ saya: { worker: { id: 'c1', label: 'backend' } } })).toEqual({
            id: 'c1',
            label: 'backend',
        })
        expect(parseWorkerRef({ saya: { worker: { id: 'c1' } } })).toEqual({ id: 'c1', label: '' })
        expect(parseWorkerRef({ saya: { worker: { label: 'x' } } })).toBeUndefined()
        expect(parseWorkerRef({})).toBeUndefined()
    })
})
