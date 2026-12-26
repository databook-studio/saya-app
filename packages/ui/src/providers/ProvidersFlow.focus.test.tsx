import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { v2Api } from '../../test/providers-fakes'
import { ProvidersFlow } from './ProvidersFlow'

const mount = () =>
    // As the dev server runs it: effects twice over.
    render(
        <ProvidersFlow
            api={v2Api()}
            keys={{ store: vi.fn(), remove: vi.fn() }}
            welcome={<p>Hello</p>}
            onSaved={vi.fn()}
        />,
        { wrapper: StrictMode }
    )

describe('ProvidersFlow: going back with the keyboard', () => {
    it('puts focus back on the provider that was chosen', async () => {
        mount()
        const tile = await screen.findByRole('button', { name: /^Groq/ })
        await userEvent.click(tile)
        await userEvent.click(screen.getByRole('button', { name: 'Back' }))
        // The tile itself, not merely something that contains its words.
        expect(screen.getByRole('button', { name: /^Groq/ })).toHaveFocus()
    })
})
