import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { EngineStatus } from './EngineStatus'
import { LinkConfirm } from './LinkConfirm'

describe('EngineStatus', () => {
    it('says it is starting, politely', () => {
        render(<EngineStatus status={{ state: 'starting' }} />)
        expect(screen.getByRole('status')).toHaveTextContent('Starting the engine')
    })

    it('shows nothing when ready', () => {
        const { container } = render(
            <EngineStatus status={{ state: 'ready', name: 'SAYA', version: '1' }} />
        )
        expect(container).toBeEmptyDOMElement()
    })

    it("shows a crash with the engine's own message, assertively, with no retry", () => {
        render(
            <EngineStatus
                status={{ state: 'crashed', message: 'transport closed: exit code 1' }}
                onRetry={vi.fn()}
            />
        )
        expect(screen.getByRole('alert')).toHaveTextContent('The engine stopped')
        expect(screen.getByText('transport closed: exit code 1')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    })

    it('shows both versions for an incompatible engine', () => {
        render(
            <EngineStatus
                status={{
                    state: 'incompatible',
                    message: 'engine speaks protocol 9',
                    engineProtocol: 9,
                    supported: { min: 1, max: 1 },
                    engineVersion: '9.0.0',
                }}
            />
        )
        expect(screen.getByText('engine speaks protocol 9')).toBeInTheDocument()
        expect(
            screen.getByText(/protocol 9 \(version 9\.0\.0\); this app supports 1 to 1/)
        ).toBeInTheDocument()
    })

    it('shows a missing key with the engine message and offers another try', async () => {
        const onRetry = vi.fn()
        render(
            <EngineStatus
                status={{ state: 'missing_key', message: 'no API key found' }}
                onRetry={onRetry}
            />
        )
        expect(screen.getByText('A provider key is needed')).toBeInTheDocument()
        expect(screen.getByText('no API key found')).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
        expect(onRetry).toHaveBeenCalledTimes(1)
    })

    it('shows a general error verbatim', () => {
        render(<EngineStatus status={{ state: 'error', message: 'bad thing' }} />)
        expect(screen.getByText('bad thing')).toBeInTheDocument()
    })
})

describe('LinkConfirm', () => {
    it('shows the whole address and opens only on request', async () => {
        const onOpen = vi.fn()
        render(
            <LinkConfirm
                url="https://example.com/a/very/long/path?q=1"
                onOpen={onOpen}
                onCancel={vi.fn()}
            />
        )
        expect(screen.getByText('https://example.com/a/very/long/path?q=1')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
        expect(onOpen).not.toHaveBeenCalled()
        await userEvent.click(screen.getByRole('button', { name: 'Open link' }))
        expect(onOpen).toHaveBeenCalledWith('https://example.com/a/very/long/path?q=1')
    })

    it('Escape cancels without opening', async () => {
        const onOpen = vi.fn()
        const onCancel = vi.fn()
        render(<LinkConfirm url="https://example.com" onOpen={onOpen} onCancel={onCancel} />)
        await userEvent.keyboard('{Escape}')
        expect(onCancel).toHaveBeenCalled()
        expect(onOpen).not.toHaveBeenCalled()
    })
})
