import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { PreviewHost } from './host-types'
import { PreviewPane } from './PreviewPane'

function fakeHost(over: Partial<PreviewHost> = {}) {
    const navigated = new Set<(url: string) => void>()
    const blocked = new Set<(host: string) => void>()
    const host: PreviewHost = {
        native: true,
        show: vi.fn().mockResolvedValue(undefined),
        bounds: vi.fn(),
        hide: vi.fn(),
        close: vi.fn(),
        step: vi.fn(),
        onNavigated: listener => {
            navigated.add(listener)
            return () => void navigated.delete(listener)
        },
        onBlocked: listener => {
            blocked.add(listener)
            return () => void blocked.delete(listener)
        },
        ...over,
    }
    return {
        host,
        navigate: (url: string) => act(() => navigated.forEach(l => l(url))),
        block: (name: string) => act(() => blocked.forEach(l => l(name))),
    }
}

const address = () => screen.getByRole('textbox', { name: 'Address' })
const open = async (text: string) => {
    await userEvent.type(address(), `${text}{Enter}`)
}

describe('PreviewPane', () => {
    it('opens a local address after normalising it, and enables the toolbar', async () => {
        const { host } = fakeHost()
        render(<PreviewPane host={host} visible />)
        expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled()
        await open('localhost:3000')
        await waitFor(() => expect(host.show).toHaveBeenCalledTimes(1))
        const [url, area] = vi.mocked(host.show).mock.calls[0]!
        expect(url).toBe('http://localhost:3000/')
        expect(area).toEqual({ x: 0, y: 0, width: 0, height: 0 })
        await waitFor(() => expect(screen.getByRole('button', { name: 'Reload' })).toBeEnabled())
        expect(address()).toHaveValue('http://localhost:3000/')
    })

    it.each([
        'https://example.com',
        'http://localhost.evil.com',
        'http://127.0.0.1@evil.com',
        'javascript:alert(1)',
        'file:///etc/passwd',
        'example.com',
    ])('refuses %s without asking the host', async text => {
        const { host } = fakeHost()
        render(<PreviewPane host={host} visible />)
        await open(text)
        expect(await screen.findByRole('alert')).toHaveTextContent(/only http addresses/)
        expect(host.show).not.toHaveBeenCalled()
        expect(screen.getByRole('button', { name: 'Reload' })).toBeDisabled()
    })

    it('shows the host refusal as text', async () => {
        const { host } = fakeHost({
            show: vi.fn().mockRejectedValue({ kind: 'denied', message: 'No.' }),
        })
        render(<PreviewPane host={host} visible />)
        await open('localhost:1')
        expect(await screen.findByRole('alert')).toHaveTextContent('No.')
        expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled()
    })

    it('steps back, forward and reload through the host', async () => {
        const { host } = fakeHost()
        render(<PreviewPane host={host} visible />)
        await open('localhost:3000')
        await waitFor(() => expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled())
        for (const name of ['Back', 'Forward', 'Reload'])
            await userEvent.click(screen.getByRole('button', { name }))
        expect(vi.mocked(host.step).mock.calls.map(c => c[0])).toEqual([
            'back',
            'forward',
            'reload',
        ])
    })

    it('follows the page and reports a blocked link without naming more than the host', async () => {
        const { host, navigate, block } = fakeHost()
        render(<PreviewPane host={host} visible />)
        navigate('http://localhost:3000/next')
        expect(address()).toHaveValue('http://localhost:3000/next')
        block('example.com')
        expect(screen.getByRole('alert')).toHaveTextContent('Blocked a link to example.com')
        navigate('http://localhost:3000/ok')
        expect(screen.queryByRole('alert')).toBeNull()
    })

    it('hides the page while not visible and shows it again, then closes it on leaving', async () => {
        const { host } = fakeHost()
        const view = render(<PreviewPane host={host} visible />)
        await open('localhost:3000')
        await waitFor(() => expect(host.show).toHaveBeenCalledTimes(1))
        view.rerender(<PreviewPane host={host} visible={false} />)
        await waitFor(() => expect(host.hide).toHaveBeenCalled())
        view.rerender(<PreviewPane host={host} visible />)
        await waitFor(() => expect(host.show).toHaveBeenCalledTimes(2))
        expect(vi.mocked(host.show).mock.calls[1]![0]).toBeUndefined()
        view.unmount()
        expect(host.close).toHaveBeenCalled()
    })

    it('steps aside while a dialog is open', async () => {
        const { host } = fakeHost()
        render(<PreviewPane host={host} visible />)
        await open('localhost:3000')
        await waitFor(() => expect(host.show).toHaveBeenCalledTimes(1))
        const dialog = document.createElement('div')
        dialog.setAttribute('role', 'dialog')
        document.body.append(dialog)
        await waitFor(() => expect(host.hide).toHaveBeenCalled())
        dialog.remove()
        await waitFor(() => expect(host.show).toHaveBeenCalledTimes(2))
    })

    it('shows a placeholder when the host cannot paint a page', async () => {
        const { host } = fakeHost({ native: false })
        render(<PreviewPane host={host} visible />)
        expect(screen.getByText('No page open.')).toBeInTheDocument()
        await open('localhost:3000')
        expect(
            await screen.findByText(/The page at http:\/\/localhost:3000\/ appears here/)
        ).toBeInTheDocument()
    })
})
