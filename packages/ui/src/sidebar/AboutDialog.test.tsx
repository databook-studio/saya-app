import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AboutDialog } from './AboutDialog'

describe('AboutDialog', () => {
    it('shows what the engine reported about itself', () => {
        render(
            <AboutDialog
                mode="about"
                engine={{ state: 'ready', name: 'SAYA', version: '0.5.8' }}
                folder="/w"
                onClose={vi.fn()}
            />
        )
        expect(screen.getByRole('dialog', { name: 'About SAYA' })).toBeInTheDocument()
        expect(screen.getByText('0.5.8')).toBeInTheDocument()
        expect(screen.getByText('Running')).toBeInTheDocument()
        expect(screen.queryByText('Working folder')).toBeNull()
    })

    it('shows diagnostics with the folder and the engine message verbatim', async () => {
        const onClose = vi.fn()
        render(
            <AboutDialog
                mode="diagnostics"
                engine={{ state: 'crashed', message: 'exit code 1' }}
                folder="/work/notes"
                onClose={onClose}
            />
        )
        expect(screen.getByRole('dialog', { name: 'Engine diagnostics' })).toBeInTheDocument()
        expect(screen.getByText('/work/notes')).toBeInTheDocument()
        expect(screen.getByText('exit code 1')).toBeInTheDocument()
        expect(screen.getByText('Stopped')).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Close' }))
        expect(onClose).toHaveBeenCalled()
    })

    it('does not invent a version', () => {
        render(
            <AboutDialog
                mode="about"
                engine={{ state: 'ready', name: 'SAYA', version: undefined }}
                folder="/w"
                onClose={vi.fn()}
            />
        )
        expect(screen.queryByText('Version')).toBeNull()
    })
})
