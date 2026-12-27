import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReachSettings, type ReachHost, type ReachStatus } from './ReachSettings'

const OFF: ReachStatus = {
    shortcutAvailable: true,
    shortcut: null,
    shortcutWorking: false,
    suggested: 'Control+Alt+Shift+Space',
    login: 'off',
    keepRunning: false,
}

function host(start: Partial<ReachStatus> = {}) {
    let now = { ...OFF, ...start }
    return {
        status: vi.fn(async () => ({ ...now })),
        setShortcut: vi.fn(async () => now),
        setOpenAtLogin: vi.fn(async () => now),
        setKeepRunning: vi.fn(async (keepRunning: boolean) => (now = { ...now, keepRunning })),
    } satisfies ReachHost
}

const NAME = 'Keep SAYA running when its window is closed'
const keep = () => screen.findByRole('switch', { name: NAME })

beforeEach(() => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Windows NT 10.0)')
})
afterEach(() => vi.restoreAllMocks())

describe('keep SAYA running when its window is closed', () => {
    it('is off by default and changes nothing by being looked at', async () => {
        const fake = host()
        const show = vi.fn()
        render(<ReachSettings host={fake} tray={{ shown: true, show }} />)
        expect(await keep()).not.toBeChecked()
        expect(fake.setKeepRunning).not.toHaveBeenCalled()
        expect(show).not.toHaveBeenCalled()
    })

    it('turns the icon on with it, and says so', async () => {
        const fake = host()
        const show = vi.fn()
        const view = render(<ReachSettings host={fake} tray={{ shown: false, show }} />)
        await userEvent.setup().click(await keep())
        expect(show).toHaveBeenCalled()
        expect(fake.setKeepRunning).toHaveBeenCalledWith(true)
        view.rerender(<ReachSettings host={fake} tray={{ shown: true, show }} />)
        await waitFor(async () => expect(await keep()).toBeChecked())
        expect(screen.getByRole('status')).toHaveTextContent(
            'SAYA is now shown in the system tray.'
        )
    })

    it('goes off when the icon is hidden', async () => {
        const fake = host({ keepRunning: true })
        const view = render(<ReachSettings host={fake} tray={{ shown: true, show: vi.fn() }} />)
        expect(await keep()).toBeChecked()
        view.rerender(<ReachSettings host={fake} tray={{ shown: false, show: vi.fn() }} />)
        await waitFor(() => expect(fake.setKeepRunning).toHaveBeenCalledWith(false))
        expect(await keep()).not.toBeChecked()
    })

    it('is not offered without an icon to come back from', async () => {
        render(<ReachSettings host={host()} />)
        await screen.findByRole('switch', { name: 'Open at login' })
        expect(screen.queryByRole('switch', { name: NAME })).toBeNull()
    })
})
