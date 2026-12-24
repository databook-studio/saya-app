import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, SILENT } from '../../test/fake-engine'
import { ChatShell } from './ChatShell'

async function mount() {
    const setup = fakeSetup()
    const prompts: unknown[][] = []
    setup.engine.on('session/prompt', params => {
        prompts.push((params as { prompt: unknown[] }).prompt)
        return SILENT
    })
    render(
        <ChatShell client={setup.client} workspace="/work/notes" host={{ openExternal: vi.fn() }} />
    )
    await waitFor(() => expect(box()).toBeEnabled())
    return { ...setup, prompts }
}

const box = () => screen.getByRole('combobox', { name: 'Message' })
const paste = (text: string) =>
    fireEvent.paste(box(), { clipboardData: { files: [], getData: () => text } })

describe('ComposerArea: large pastes', () => {
    it('turns text over 2,000 characters into a chip, leaving the draft alone, and sends it whole', async () => {
        const s = await mount()
        const big = `start ${'word '.repeat(600)}end`
        expect(paste(big)).toBe(false)
        expect(box()).toHaveValue('')
        const chips = screen.getByRole('list', { name: 'Pasted text' })
        expect(chips).toHaveTextContent('Pasted text · 3.0k characters')
        await userEvent.type(box(), 'summarise this{Enter}')
        await waitFor(() => expect(s.prompts).toHaveLength(1))
        expect(s.prompts[0]).toEqual([
            { type: 'text', text: 'summarise this' },
            { type: 'text', text: `Pasted text (${big.length} characters):\n\n${big}` },
        ])
        expect(screen.queryByRole('list', { name: 'Pasted text' })).toBeNull()
    })

    it('pastes shorter text into the box as usual', async () => {
        await mount()
        expect(paste('short text')).toBe(true)
        expect(screen.queryByRole('list', { name: 'Pasted text' })).toBeNull()
    })

    it('can remove the chip, and a chip alone is enough to send', async () => {
        const s = await mount()
        paste('x'.repeat(2500))
        await userEvent.click(screen.getByRole('button', { name: /^Remove pasted text/ }))
        expect(screen.queryByRole('list', { name: 'Pasted text' })).toBeNull()
        paste('x'.repeat(2500))
        await userEvent.type(box(), '{Enter}')
        await waitFor(() => expect(s.prompts).toHaveLength(1))
        expect(s.prompts[0]).toHaveLength(1)
    })

    it('refuses a sixth paste with a short notice', async () => {
        await mount()
        for (let i = 0; i < 5; i++) paste('x'.repeat(2100))
        paste('x'.repeat(2100))
        expect(await screen.findByText(/up to 5 pasted texts/i)).toBeInTheDocument()
        expect(screen.getAllByRole('button', { name: /^Remove pasted text/ })).toHaveLength(5)
    })
})
