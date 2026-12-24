import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { scriptedSetup } from '../../test/fake-engine'
import { ChatShell } from './ChatShell'

describe('ChatShell: a research turn from the scripted engine', () => {
    it('shows thinking, folds the reads, keeps the plan open, and ends with a footer', async () => {
        const setup = scriptedSetup(1)
        render(
            <ChatShell
                client={setup.client}
                workspace="/work/notes"
                host={{ openExternal: vi.fn() }}
            />
        )
        const box = await screen.findByRole('combobox', { name: 'Message' })
        await waitFor(() => expect(box).toBeEnabled())
        await userEvent.type(box, 'research the launch{Enter}')
        expect(await screen.findByText('Thinking')).toBeInTheDocument()
        expect(await screen.findByRole('region', { name: 'Read 4 files' })).toBeInTheDocument()
        await userEvent.click(await screen.findByRole('button', { name: 'Allow once' }))
        expect(await screen.findByText(/^Worked for/)).toBeInTheDocument()
        const plan = screen.getByRole('list', { name: 'Tasks' })
        expect(within(plan).getAllByRole('listitem')).toHaveLength(3)
    })
})
