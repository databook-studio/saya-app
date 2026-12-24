import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { RewindResult, RewindScope } from '@saya/acp-client'
import { RewindDialog } from './RewindDialog'

const preview = (over: Partial<RewindResult> = {}): RewindResult => ({
    dryRun: true,
    turnsRemoved: 2,
    files: ['out.txt', 'src/a.ts'],
    skipped: [],
    ...over,
})
const ALL: RewindScope[] = ['conversation', 'files', 'both']

function show(rewind: (scope: RewindScope, dryRun: boolean) => Promise<RewindResult>, over = {}) {
    const props = { onClose: vi.fn(), onDone: vi.fn() }
    render(<RewindDialog scopes={ALL} onRewind={rewind} {...props} {...over} />)
    return props
}

describe('RewindDialog', () => {
    it('lists what would change before anything is confirmed', async () => {
        const rewind = vi.fn().mockResolvedValue(preview())
        show(rewind)
        expect(await screen.findByText('out.txt')).toBeInTheDocument()
        expect(screen.getByText('src/a.ts')).toBeInTheDocument()
        expect(rewind).toHaveBeenCalledWith('both', true)
        expect(rewind).not.toHaveBeenCalledWith(expect.anything(), false)
        expect(screen.getByRole('radio', { name: /^Both/ })).toBeChecked()
        expect(screen.getByText(/2 later exchanges/)).toBeInTheDocument()
    })

    it('confirms with the chosen scope and hands the result back', async () => {
        const rewind = vi
            .fn()
            .mockResolvedValueOnce(preview())
            .mockResolvedValueOnce(preview({ dryRun: false }))
        const props = show(rewind)
        await screen.findByText('out.txt')
        await userEvent.click(screen.getByRole('radio', { name: /^Conversation/ }))
        expect(screen.queryByText('out.txt')).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'Rewind' }))
        await waitFor(() => expect(rewind).toHaveBeenLastCalledWith('conversation', false))
        await waitFor(() =>
            expect(props.onDone).toHaveBeenCalledWith(
                'conversation',
                expect.objectContaining({ dryRun: false })
            )
        )
    })

    it('disables the Files scopes with the engine’s reason when it refuses them', async () => {
        const rewind = vi.fn(async (scope: RewindScope) => {
            if (scope === 'both') throw new Error('that message came before this run')
            return preview({ files: [], turnsRemoved: 1 })
        })
        show(rewind)
        expect(await screen.findByText(/that message came before this run/)).toBeInTheDocument()
        expect(screen.getByRole('radio', { name: /^Files/ })).toBeDisabled()
        expect(screen.getByRole('radio', { name: /^Both/ })).toBeDisabled()
        expect(screen.getByRole('radio', { name: /^Conversation/ })).toBeChecked()
        expect(screen.getByRole('button', { name: 'Rewind' })).toBeEnabled()
    })

    it('says so when no file would change', async () => {
        show(vi.fn().mockResolvedValue(preview({ files: [] })))
        expect(await screen.findByText('No files would change.')).toBeInTheDocument()
    })

    it('does not offer a scope the engine did not advertise', async () => {
        show(vi.fn().mockResolvedValue(preview()), { scopes: ['conversation'] })
        await screen.findByRole('radio', { name: /^Conversation/ })
        expect(screen.queryByRole('radio', { name: /^Files/ })).toBeNull()
        expect(screen.queryByRole('radio', { name: /^Both/ })).toBeNull()
    })

    it('keeps the dialog open and shows the engine’s words when the rewind fails', async () => {
        const rewind = vi
            .fn()
            .mockResolvedValueOnce(preview())
            .mockRejectedValueOnce(new Error('the files changed'))
        const props = show(rewind)
        await screen.findByText('out.txt')
        await userEvent.click(screen.getByRole('button', { name: 'Rewind' }))
        expect(await screen.findByRole('alert')).toHaveTextContent('the files changed')
        expect(props.onDone).not.toHaveBeenCalled()
        expect(props.onClose).not.toHaveBeenCalled()
    })

    it('Cancel closes without rewinding', async () => {
        const rewind = vi.fn().mockResolvedValue(preview())
        const props = show(rewind)
        await screen.findByText('out.txt')
        await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
        expect(props.onClose).toHaveBeenCalled()
        expect(rewind).toHaveBeenCalledTimes(1)
    })

    it('names files the engine left alone', async () => {
        show(vi.fn().mockResolvedValue(preview({ skipped: ['notes.md'] })))
        expect(await screen.findByText(/notes\.md/)).toBeInTheDocument()
    })
})
