import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { SILENT } from '../../test/fake-engine'
import { PHASES_V2, PROFILES_V2, phaseEngine } from '../../test/phase-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'

async function mount(version = 2, profiles: unknown = PROFILES_V2) {
    const setup = phaseEngine(true, version)
    setup.engine.on('_saya/setup/profiles', () => profiles as never)
    render(
        <ChatShell client={setup.client} workspace="/work/notes" host={{ openExternal: vi.fn() }} />
    )
    const store = storeFor(setup.client)
    await waitFor(() => expect(store.getSnapshot().engine.state).toBe('ready'))
    await act(() => store.newSession())
    return { ...setup, store }
}

const openModel = () =>
    screen.findByRole('button', { name: /^Model:/ }).then(b => userEvent.click(b))

const refuse =
    (message: string, code = -32002) =>
    () => {
        throw { code, message }
    }

describe('ChatShell: review and stronger model', () => {
    it('shows a plain Review button, and the review model and stronger model in the popover', async () => {
        await mount()
        const review = await screen.findByRole('button', { name: 'Review' })
        expect(review).toBeEnabled()
        expect(screen.queryByText('Review · gpt-mini')).toBeNull()
        expect(screen.queryByRole('button', { name: 'Use stronger model' })).toBeNull()
        await openModel()
        expect(await screen.findByText('Review · gpt-mini')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Use stronger model' })).toBeEnabled()
    })

    it('shows none of it for a version 1 engine', async () => {
        const { engine, store } = await mount(1)
        await act(async () => {
            await store.review()
            await store.escalate()
        })
        expect(engine.count('_saya/session/escalate')).toBe(0)
        const items = store.getSnapshot().sessions.s1?.items ?? []
        expect(items.filter(item => item.kind === 'notice')).toEqual([])
        await openModel()
        await screen.findByRole('button', { name: 'Plan · claude-x' })
        expect(screen.queryByRole('button', { name: 'Review' })).toBeNull()
        expect(screen.queryByRole('button', { name: 'Use stronger model' })).toBeNull()
        expect(screen.queryByText(/^Review ·/)).toBeNull()
        expect(engine.count('_saya/session/review')).toBe(0)
    })

    it('leaves out Use stronger model, and the chip, when no role sets them', async () => {
        const bare = { ...PROFILES_V2, roles: { plan: PROFILES_V2.roles.plan } }
        const { engine } = await mount(2, bare)
        engine.on('_saya/session/phaseModels', () => ({ ...PHASES_V2, review: undefined }))
        await screen.findByRole('button', { name: 'Review' })
        await openModel()
        await screen.findByRole('button', { name: 'Build · gpt-x' })
        expect(screen.queryByRole('button', { name: 'Use stronger model' })).toBeNull()
    })

    it('runs a review and shows the turn as running until it ends', async () => {
        const { engine } = await mount()
        engine.on('_saya/session/review', () => SILENT)
        await userEvent.click(await screen.findByRole('button', { name: 'Review' }))
        await waitFor(() => expect(screen.getByRole('button', { name: 'Review' })).toBeDisabled())
        expect(engine.received.find(f => f.method === '_saya/session/review')?.params).toEqual({
            sessionId: 's1',
        })
        act(() => engine.reply('_saya/session/review', { stopReason: 'end_turn' }))
        await waitFor(() => expect(screen.getByRole('button', { name: 'Review' })).toBeEnabled())
    })

    it('turns Review off with the engine sentence where no review can run', async () => {
        const { engine, store } = await mount()
        engine.on('_saya/session/review', refuse('Review needs a git repository.'))
        await userEvent.click(await screen.findByRole('button', { name: 'Review' }))
        await waitFor(() =>
            expect(screen.getByRole('button', { name: 'Review' })).toHaveAttribute(
                'title',
                'Review needs a git repository.'
            )
        )
        expect(screen.getByRole('button', { name: 'Review' })).toBeDisabled()
        expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()
        expect(store.getSnapshot().sessions.s1?.turn.status).toBe('idle')
        expect(screen.getAllByText('Review needs a git repository.').length).toBeGreaterThan(0)
    })

    it('moves the chat to the stronger model on a click', async () => {
        const { engine } = await mount()
        engine.on('_saya/session/escalate', () => ({}))
        engine.on('_saya/session/phaseModels', () => ({
            ...PHASES_V2,
            escalated: { profile: 'planner', provider: 'anthropic', model: 'claude-x' },
        }))
        await openModel()
        await userEvent.click(await screen.findByRole('button', { name: 'Use stronger model' }))
        expect(engine.received.find(f => f.method === '_saya/session/escalate')?.params).toEqual({
            sessionId: 's1',
        })
        await openModel()
        await waitFor(() =>
            expect(screen.getByRole('button', { name: 'Use stronger model' })).toBeDisabled()
        )
    })

    it('says in the transcript when the engine fell back, escalated or reviewed', async () => {
        const { engine } = await mount()
        await screen.findByRole('button', { name: 'Review' })
        const say = (phase: string, reason: string, model: string) =>
            act(() =>
                engine.update('s1', {
                    sessionUpdate: 'session_info_update',
                    _meta: {
                        saya: {
                            phaseModel: { phase, reason, profile: 'x', provider: 'groq', model },
                        },
                    },
                })
            )
        say('build', 'fallback', 'g-1')
        expect(await screen.findByText('Switched to g-1: OpenAI was unavailable')).toBeVisible()
        say('review', 'review', 'r-1')
        expect(await screen.findByText('Reviewing with r-1')).toBeVisible()
        say('build', 'escalate', 'claude-x')
        expect(await screen.findByText('Escalated to claude-x')).toBeVisible()
        await openModel()
        expect(await screen.findByRole('button', { name: 'Build · claude-x' })).toBeVisible()
        expect(screen.getByRole('button', { name: 'Use stronger model' })).toBeDisabled()
    })
})

describe('ChatShell: the escalation ask', () => {
    const ask = (id: string) => ({
        id,
        method: 'session/request_permission',
        params: {
            sessionId: 's1',
            toolCall: { toolCallId: 'esc', title: 'Switch model', kind: 'switch_mode' },
            options: [
                { optionId: 'yes', name: 'Allow', kind: 'allow_once' },
                { optionId: 'no', name: 'Keep going', kind: 'reject_once' },
            ],
            _meta: {
                saya: {
                    escalation: {
                        profile: 'planner',
                        model: 'claude-x',
                        reason: 'Stuck on a test.',
                    },
                },
            },
        },
    })
    const answer = (engine: Awaited<ReturnType<typeof mount>>['engine'], id: string) =>
        engine.received.find(f => f.id === id && !('method' in f))

    it('renders a clear card and answers Allow with the engine option', async () => {
        const { engine } = await mount()
        await screen.findByRole('button', { name: 'Review' })
        act(() => engine.send(ask('e1')))
        const card = await screen.findByRole('alertdialog', {
            name: 'Switch to claude-x for this task?',
        })
        expect(within(card).getByText('Stuck on a test.')).toBeInTheDocument()
        await userEvent.click(within(card).getByRole('button', { name: 'Allow' }))
        await waitFor(() =>
            expect(answer(engine, 'e1')).toMatchObject({
                result: { outcome: { outcome: 'selected', optionId: 'yes' } },
            })
        )
    })

    it('keeps going with the reject option', async () => {
        const { engine } = await mount()
        await screen.findByRole('button', { name: 'Review' })
        act(() => engine.send(ask('e2')))
        await userEvent.click(await screen.findByRole('button', { name: 'Keep going' }))
        await waitFor(() =>
            expect(answer(engine, 'e2')).toMatchObject({
                result: { outcome: { outcome: 'selected', optionId: 'no' } },
            })
        )
    })
})
