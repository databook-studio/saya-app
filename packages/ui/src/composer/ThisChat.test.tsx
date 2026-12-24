import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ModelProfile, PhaseModels } from '@saya/acp-client'
import { ThisChat } from './ThisChat'

const profile = (name: string, model: string, description?: string): ModelProfile => ({
    name,
    model,
    provider: 'p',
    layer: 'user',
    editable: true,
    usable: true,
    ...(description ? { description } : {}),
})
const PROFILES = [profile('planner', 'claude-x', 'deep planning'), profile('fast', 'gpt-mini')]
const slot = (model: string, over: Partial<PhaseModels['plan']> = {}) => ({
    profile: null,
    provider: 'p',
    model,
    overridden: false,
    ...over,
})
const PHASES: PhaseModels = { active: 'build', plan: slot('claude-x'), build: slot('gpt-x') }

function mount(
    phases: PhaseModels = PHASES,
    extra: {
        busy?: boolean
        profiles?: ModelProfile[]
        escalate?: { target: string | undefined; used: boolean; onEscalate(): void }
    } = {}
) {
    const onPick = vi.fn()
    const close = vi.fn()
    render(
        <ThisChat
            phases={phases}
            profiles={extra.profiles ?? PROFILES}
            busy={extra.busy ?? false}
            onPick={onPick}
            escalate={extra.escalate}
            close={close}
        />
    )
    return { onPick, close }
}

describe('ThisChat', () => {
    it('lists Plan and Build with their model, and marks the active phase', () => {
        mount()
        expect(screen.getByRole('button', { name: 'Plan · claude-x' })).not.toHaveAttribute(
            'data-active'
        )
        expect(screen.getByRole('button', { name: 'Build · gpt-x' })).toHaveAttribute(
            'data-active',
            'true'
        )
    })

    it('opens the profile list for a phase and sets a per-chat override', async () => {
        const { onPick, close } = mount()
        await userEvent.click(screen.getByRole('button', { name: 'Build · gpt-x' }))
        const list = screen.getByRole('listbox', { name: 'Build model' })
        expect(within(list).getAllByRole('option')).toHaveLength(2)
        await userEvent.click(within(list).getByRole('option', { name: /fast/ }))
        expect(onPick).toHaveBeenCalledWith('build', 'fast')
        expect(close).toHaveBeenCalled()
    })

    it('marks the profile the phase uses as selected, and shows its description', async () => {
        mount({ ...PHASES, build: slot('claude-x', { profile: 'planner', overridden: true }) })
        await userEvent.click(screen.getByRole('button', { name: /^Build · claude-x/ }))
        const list = screen.getByRole('listbox', { name: 'Build model' })
        expect(within(list).getByRole('option', { name: /planner/ })).toHaveAttribute(
            'aria-selected',
            'true'
        )
        expect(within(list).getByRole('option', { name: /fast/ })).toHaveAttribute(
            'aria-selected',
            'false'
        )
        expect(within(list).getByRole('option', { name: /planner/ })).toHaveAttribute(
            'title',
            'deep planning'
        )
    })

    it('offers Reset to configured only for an overridden phase', async () => {
        const { onPick, close } = mount({
            ...PHASES,
            build: slot('gpt-mini', { profile: 'fast', overridden: true }),
        })
        await userEvent.click(screen.getByRole('button', { name: /^Build · gpt-mini/ }))
        await userEvent.click(screen.getByRole('button', { name: 'Reset to configured' }))
        expect(onPick).toHaveBeenCalledWith('build', null)
        expect(close).toHaveBeenCalledTimes(1)
    })

    it('has no reset when nothing is overridden', async () => {
        mount()
        await userEvent.click(screen.getByRole('button', { name: 'Plan · claude-x' }))
        expect(screen.queryByRole('button', { name: 'Reset to configured' })).toBeNull()
    })

    it('cannot change a phase while a turn runs', () => {
        mount(PHASES, { busy: true })
        expect(screen.getByRole('button', { name: 'Plan · claude-x' })).toBeDisabled()
    })

    it('says when there are no profiles to choose from', async () => {
        mount(PHASES, { profiles: [] })
        await userEvent.click(screen.getByRole('button', { name: 'Plan · claude-x' }))
        expect(screen.getByText(/No model profiles yet/)).toBeInTheDocument()
    })

    it('shows the review model as text when a role sets one, and not otherwise', () => {
        mount({ ...PHASES, review: slot('r-1') })
        expect(screen.getByText('Review · r-1')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /^Review/ })).toBeNull()
    })

    it('has no review line without a review role', () => {
        mount()
        expect(screen.queryByText(/^Review ·/)).toBeNull()
    })

    it('moves to the stronger model on a click, and names it', async () => {
        const onEscalate = vi.fn()
        const { close } = mount(PHASES, {
            escalate: { target: 'claude-x', used: false, onEscalate },
        })
        const button = screen.getByRole('button', { name: 'Use stronger model' })
        expect(button).toHaveAttribute('title', 'Move this chat to claude-x')
        await userEvent.click(button)
        expect(onEscalate).toHaveBeenCalledTimes(1)
        expect(close).toHaveBeenCalledTimes(1)
    })

    it('cannot move to the stronger model while a turn runs', () => {
        mount(PHASES, {
            busy: true,
            escalate: { target: 'claude-x', used: false, onEscalate: vi.fn() },
        })
        expect(screen.getByRole('button', { name: 'Use stronger model' })).toBeDisabled()
    })

    it('leaves the stronger model out when no role sets one', () => {
        mount()
        expect(screen.queryByRole('button', { name: 'Use stronger model' })).toBeNull()
    })

    it('is off for the stronger model once the chat uses it', () => {
        mount(PHASES, { escalate: { target: 'claude-x', used: true, onEscalate: vi.fn() } })
        const button = screen.getByRole('button', { name: 'Use stronger model' })
        expect(button).toBeDisabled()
        expect(button).toHaveAttribute('title', 'This chat already uses claude-x')
    })
})
