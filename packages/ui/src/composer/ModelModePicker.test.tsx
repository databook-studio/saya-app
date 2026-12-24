import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { emptySession } from '../state/session-view'
import type { SessionView } from '../state/types'
import { ModelModePicker } from './ModelModePicker'

const session = (over: Partial<SessionView> = {}): SessionView => ({
    ...emptySession('s1', '/w'),
    modes: {
        currentModeId: 'ask',
        availableModes: [
            { id: 'ask', name: 'Ask' },
            { id: 'accept-edits', name: 'Accept edits' },
            { id: 'read-only', name: 'Read only' },
        ],
    },
    configOptions: [
        {
            type: 'select',
            id: 'model',
            name: 'Model',
            currentValue: 'a',
            options: [
                { value: 'a', name: 'Model A' },
                { value: 'b', name: 'Model B' },
            ],
        },
    ],
    ...over,
})

describe('ModelModePicker', () => {
    it('offers the modes the engine reported', () => {
        render(<ModelModePicker session={session()} onMode={vi.fn()} />)
        const mode = screen.getByRole('combobox', { name: 'Mode' })
        expect(Array.from((mode as HTMLSelectElement).options).map(o => o.text)).toEqual([
            'Ask',
            'Accept edits',
            'Read only',
        ])
        expect(mode).toHaveValue('ask')
    })

    it('reports a change to the callback and leaves the value to the engine', async () => {
        const onMode = vi.fn()
        render(<ModelModePicker session={session()} onMode={onMode} />)
        await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Mode' }), 'read-only')
        expect(onMode).toHaveBeenCalledWith('read-only')
        expect(screen.getByRole('combobox', { name: 'Mode' })).toHaveValue('ask')
    })

    it('never lists a bypass mode, even if the engine sent one', () => {
        const s = session({
            modes: {
                currentModeId: 'ask',
                availableModes: [
                    { id: 'ask', name: 'Ask' },
                    { id: 'bypassPermissions', name: 'Bypass permissions' },
                    { id: 'yolo', name: 'Skip approvals' },
                ],
            },
        })
        render(<ModelModePicker session={s} onMode={vi.fn()} />)
        const options = Array.from(
            (screen.getByRole('combobox', { name: 'Mode' }) as HTMLSelectElement).options
        )
        expect(options.map(o => o.text)).toEqual(['Ask'])
    })

    it.each([
        ['an id', { id: 'yolo', name: 'Fast' }],
        ['a name', { id: 'fast', name: 'Bypass' }],
    ])('never lists an unmarked mode with only %s that looks like bypass', (_, lookalike) => {
        const s = session({
            modes: {
                currentModeId: 'ask',
                availableModes: [{ id: 'ask', name: 'Ask' }, lookalike],
            },
        })
        render(<ModelModePicker session={s} onMode={vi.fn()} bypass />)
        const options = Array.from(
            (screen.getByRole('combobox', { name: 'Mode' }) as HTMLSelectElement).options
        )
        expect(options.map(o => o.text)).toEqual(['Ask'])
    })

    it('does not show a bypass mode that is somehow current', () => {
        const s = session({
            modes: {
                currentModeId: 'bypass',
                availableModes: [
                    { id: 'ask', name: 'Ask' },
                    { id: 'bypass', name: 'Bypass' },
                ],
            },
        })
        render(<ModelModePicker session={s} onMode={vi.fn()} />)
        expect(screen.getByRole('combobox', { name: 'Mode' })).toHaveDisplayValue('Unavailable')
    })

    it('shows a pending change as waiting and locks the picker', () => {
        render(<ModelModePicker session={session({ settingsPending: true })} onMode={vi.fn()} />)
        expect(screen.getByRole('status')).toHaveTextContent('Waiting for the engine')
        expect(screen.getByRole('combobox', { name: 'Mode' })).toBeDisabled()
    })

    it('shows only what the session reported', () => {
        render(
            <ModelModePicker
                session={session({ modes: undefined, configOptions: [] })}
                onMode={vi.fn()}
            />
        )
        expect(screen.queryByRole('combobox')).toBeNull()
    })

    it('leaves the model and effort to the input row: no duplicate down here', () => {
        const effort = {
            type: 'select' as const,
            id: 'effort',
            name: 'Effort',
            currentValue: 'low',
            options: [{ value: 'low', name: 'low' }],
        }
        const s = session()
        render(
            <ModelModePicker
                session={{ ...s, configOptions: [...s.configOptions, effort] }}
                onMode={vi.fn()}
            />
        )
        expect(screen.queryByRole('button', { name: /^Model/ })).toBeNull()
        expect(screen.queryByRole('combobox', { name: 'Reasoning effort' })).toBeNull()
    })

    it("lists the engine's plan mode", () => {
        const s = session({
            modes: {
                currentModeId: 'ask',
                availableModes: [
                    { id: 'ask', name: 'Ask' },
                    { id: 'plan', name: 'Plan', description: 'Plan first, then approve' },
                ],
            },
        })
        render(<ModelModePicker session={s} onMode={vi.fn()} />)
        const mode = screen.getByRole('combobox', { name: 'Mode' }) as HTMLSelectElement
        expect(Array.from(mode.options).map(o => o.text)).toEqual(['Ask', 'Plan'])
    })
})
