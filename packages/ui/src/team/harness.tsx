import { render } from '@testing-library/react'
import { expect } from 'vitest'
import { fakeSetup, INIT } from '../../test/fake-engine'
import { begin, make, until } from '../../test/store-helpers'
import { useStoreState } from '../state/hooks'
import type { SayaStore } from '../state/store'
import { TeamSection } from './TeamSection'

const V1 = { version: 1, maxBackground: 3 }
const V2 = { version: 2, maxBackground: 3, maxMessages: 32, maxMessageBytes: 2048 }
export { V1, V2 }

export const worker = (over: Record<string, unknown> = {}) => ({
    id: 'c1',
    label: 'backend',
    profile: 'fast',
    provider: 'openai',
    model: 'gpt-x-mini',
    skills: ['review', 'tidy'],
    allowWrite: true,
    background: true,
    status: 'running',
    step: 'Reading a.ts',
    files: [],
    elapsedMs: 65_000,
    ...over,
})

const Harness = ({ store }: { store: SayaStore }) => {
    const state = useStoreState(store)
    const session = state.activeId ? state.sessions[state.activeId] : undefined
    return <TeamSection store={store} state={state} session={session} />
}

/** A chat on a fake engine that advertises a team (or none), with the page mounted. */
export async function mountTeam(
    team?: object,
    workers: Record<string, unknown>[] = [worker()],
    messages: Record<string, unknown>[] = []
) {
    const ctx = fakeSetup()
    ctx.engine.on('initialize', () => ({
        ...INIT,
        agentCapabilities: {
            ...INIT.agentCapabilities,
            _meta: { saya: { childSessions: { maxChildren: 64 }, ...(team ? { team } : {}) } },
        },
    }))
    ctx.engine.on('_saya/team/list', () => ({ workers }))
    ctx.engine.on('_saya/team/messages', () => ({ messages }))
    const store = make(ctx.client)
    await begin(store)
    for (const w of workers) {
        ctx.engine.send({
            method: '_saya/childSession',
            params: {
                sessionId: 's1',
                parentSessionId: 's1',
                childSessionId: w.id,
                title: w.label,
                status: w.status === 'waiting_approval' ? 'running' : w.status,
                background: w.background,
                profile: w.profile,
                provider: w.provider,
                model: w.model,
                skills: w.skills,
                allowWrite: w.allowWrite,
            },
        })
    }
    await until(() =>
        expect(Object.keys(store.getSnapshot().children)).toHaveLength(workers.length)
    )
    const view = render(<Harness store={store} />)
    return { ...ctx, store, ...view }
}

export const message = (id: string, from: string, to: string, text = `text ${id}`) => ({
    id,
    from,
    to,
    text,
    at: `2026-12-15T10:00:${id.replace(/\D/g, '').padStart(2, '0')}Z`,
})

/** A live `session_info_update` carrying one team message. */
export const liveMessage = (m: object) => ({
    sessionUpdate: 'session_info_update',
    _meta: { saya: { team: { message: m } } },
})
