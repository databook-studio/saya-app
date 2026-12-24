import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { emptySession } from '../state/session-view'
import { ModelModePicker } from './ModelModePicker'

const session = (current: string) => ({
    ...emptySession('s1', '/w'),
    modes: {
        currentModeId: current,
        availableModes: [
            { id: 'ask', name: 'Ask' },
            { id: 'bypass', name: 'Bypass', dangerous: true },
            { id: 'read-only', name: 'Read only' },
        ],
    },
})
const options = () =>
    Array.from((screen.getByRole('combobox', { name: 'Mode' }) as HTMLSelectElement).options)

describe('ModelModePicker: bypass', () => {
    it('does not list the dangerous mode unless the user opted in', () => {
        render(<ModelModePicker session={session('ask')} onMode={() => undefined} />)
        expect(options().map(o => o.text)).toEqual(['Ask', 'Read only'])
    })

    it('lists it last as Bypass permissions when allowed', () => {
        render(<ModelModePicker session={session('ask')} onMode={() => undefined} bypass />)
        expect(options().map(o => o.text)).toEqual(['Ask', 'Read only', 'Bypass permissions'])
        expect(screen.getByRole('combobox', { name: 'Mode' }).closest('span')).not.toHaveAttribute(
            'data-danger'
        )
    })

    it('shows the chip in the warning colour while the chat is in bypass', () => {
        render(<ModelModePicker session={session('bypass')} onMode={() => undefined} bypass />)
        expect(screen.getByRole('combobox', { name: 'Mode' })).toHaveValue('bypass')
        expect(screen.getByRole('combobox', { name: 'Mode' }).closest('span')).toHaveAttribute(
            'data-danger',
            'true'
        )
    })

    it('shows no warning colour for a dangerous current mode the user has not opted into', () => {
        render(<ModelModePicker session={session('bypass')} onMode={() => undefined} />)
        const mode = screen.getByRole('combobox', { name: 'Mode' })
        expect(mode).toHaveDisplayValue('Unavailable')
        expect(mode.closest('span')).not.toHaveAttribute('data-danger')
    })
})
