import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReachSettings, shortcutLabel, type ReachHost, type ReachStatus } from './ReachSettings'

const OFF: ReachStatus = {
    shortcutAvailable: true,
    shortcut: null,
    shortcutWorking: false,
    suggested: 'Control+Alt+Shift+Space',
    login: 'off',
}

function host(start: Partial<ReachStatus> = {}) {
    let now = { ...OFF, ...start }
    const fake = {
        status: vi.fn(async () => ({ ...now })),
        setShortcut: vi.fn(async (shortcut: string | null) => {
            now = { ...now, shortcut, shortcutWorking: shortcut !== null }
            return now
        }),
        setOpenAtLogin: vi.fn(async (on: boolean) => {
            now = { ...now, login: on ? 'on' : 'off' }
            return now
        }),
    }
    return {
        fake: fake satisfies ReachHost,
        change: (s: Partial<ReachStatus>) => Object.assign(now, s),
    }
}

const shortcutSwitch = () => screen.findByRole('switch', { name: 'Open from anywhere' })
const loginSwitch = () => screen.findByRole('switch', { name: 'Open at login' })
const press = (key: Partial<KeyboardEventInit>) => fireEvent.keyDown(window, key)

beforeEach(() => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Windows NT 10.0)')
})
afterEach(() => vi.restoreAllMocks())

describe('open from anywhere and open at login', () => {
    it('shows both off and changes nothing by being looked at', async () => {
        const { fake } = host()
        render(<ReachSettings host={fake} />)
        expect(await shortcutSwitch()).not.toBeChecked()
        expect(await loginSwitch()).not.toBeChecked()
        expect(fake.setShortcut).not.toHaveBeenCalled()
        expect(fake.setOpenAtLogin).not.toHaveBeenCalled()
    })

    it('registers nothing until a combination is chosen', async () => {
        const { fake } = host()
        render(<ReachSettings host={fake} />)
        await userEvent.click(await shortcutSwitch())
        expect(fake.setShortcut).not.toHaveBeenCalled()
        await userEvent.click(screen.getByRole('button', { name: /^Use Ctrl\+Alt\+Shift\+Space$/ }))
        expect(fake.setShortcut).toHaveBeenCalledWith('Control+Alt+Shift+Space')
        expect(await shortcutSwitch()).toBeChecked()
    })

    it('records the keys pressed, waiting while only modifiers are down', async () => {
        const { fake } = host()
        render(<ReachSettings host={fake} />)
        await userEvent.click(await shortcutSwitch())
        press({ key: 'Control', code: 'ControlLeft', ctrlKey: true })
        expect(fake.setShortcut).not.toHaveBeenCalled()
        press({ key: 'j', code: 'KeyJ', ctrlKey: true, altKey: true })
        expect(fake.setShortcut).toHaveBeenCalledWith('Control+Alt+KeyJ')
        expect(await screen.findByText('Ctrl+Alt+J')).toBeInTheDocument()
    })

    it('asks for a modifier besides Shift', async () => {
        const { fake } = host()
        render(<ReachSettings host={fake} />)
        await userEvent.click(await shortcutSwitch())
        press({ key: 'J', code: 'KeyJ', shiftKey: true })
        expect(await screen.findByRole('alert')).toHaveTextContent('besides Shift')
        expect(fake.setShortcut).not.toHaveBeenCalled()
    })

    it('stops recording on Escape without closing anything behind it', async () => {
        const { fake } = host()
        const behind = vi.fn()
        document.addEventListener('keydown', behind, true)
        render(<ReachSettings host={fake} />)
        await userEvent.click(await shortcutSwitch())
        behind.mockClear()
        press({ key: 'Escape', code: 'Escape' })
        fireEvent.keyDown(document.body, { key: 'x', code: 'KeyX' })
        document.removeEventListener('keydown', behind, true)
        expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument()
        expect(behind).toHaveBeenCalledTimes(1)
        expect(fake.setShortcut).not.toHaveBeenCalled()
    })

    it('says so when the system refuses, and keeps the old one', async () => {
        const { fake } = host({ shortcut: 'Control+Alt+KeyK', shortcutWorking: true })
        fake.setShortcut.mockRejectedValueOnce({
            kind: 'denied',
            message: 'The system would not give SAYA that shortcut.',
        })
        render(<ReachSettings host={fake} />)
        await userEvent.click(await screen.findByRole('button', { name: 'Change shortcut' }))
        press({ key: 'j', code: 'KeyJ', ctrlKey: true })
        expect(await screen.findByRole('alert')).toHaveTextContent('would not give')
        expect(screen.getByText('Ctrl+Alt+K')).toBeInTheDocument()
    })

    it('turns the shortcut off', async () => {
        const { fake } = host({ shortcut: 'Control+Alt+KeyK', shortcutWorking: true })
        render(<ReachSettings host={fake} />)
        await userEvent.click(await shortcutSwitch())
        expect(fake.setShortcut).toHaveBeenCalledWith(null)
    })

    it('says when the saved one is not working, and when none can be had', async () => {
        const saved = host({ shortcut: 'Control+Alt+KeyK', shortcutWorking: false })
        const view = render(<ReachSettings host={saved.fake} />)
        expect(await screen.findByRole('alert')).toHaveTextContent('not working')
        view.unmount()
        render(<ReachSettings host={host({ shortcutAvailable: false }).fake} />)
        expect(await shortcutSwitch()).toBeDisabled()
        expect(screen.getByText(/Not available/)).toBeInTheDocument()
    })

    it('turns open at login on and off', async () => {
        const { fake } = host()
        render(<ReachSettings host={fake} />)
        await userEvent.click(await loginSwitch())
        expect(fake.setOpenAtLogin).toHaveBeenLastCalledWith(true)
        expect(await loginSwitch()).toBeChecked()
        await userEvent.click(await loginSwitch())
        expect(fake.setOpenAtLogin).toHaveBeenLastCalledWith(false)
    })

    it('reads the real state again when the window comes back', async () => {
        const { fake, change } = host({ login: 'on' })
        render(<ReachSettings host={fake} />)
        expect(await loginSwitch()).toBeChecked()
        change({ login: 'blocked' })
        fireEvent.focus(window)
        expect(await screen.findByText(/Turned off in your system/)).toBeInTheDocument()
        expect(await loginSwitch()).not.toBeChecked()
    })

    it('writes a combination the way the system does', () => {
        const held = 'Control+Alt+Shift+Super+ArrowUp'
        expect(shortcutLabel(held, 'mac')).toBe('⌃⌥⇧⌘↑')
        expect(shortcutLabel(held, 'windows')).toBe('Ctrl+Alt+Shift+Win+Up')
        expect(shortcutLabel('Super+Digit1', 'linux')).toBe('Super+1')
    })

    it('is disabled where an entry would not work', async () => {
        render(<ReachSettings host={host({ login: null }).fake} />)
        expect(await loginSwitch()).toBeDisabled()
    })

    it('groups the two under one heading and says what to press', async () => {
        render(<ReachSettings host={host().fake} />)
        expect(await screen.findByRole('heading', { name: 'Opening SAYA' })).toBeInTheDocument()
        await userEvent.click(await shortcutSwitch())
        expect(screen.getByRole('status')).toHaveTextContent(
            'Press the new shortcut: hold Ctrl, Alt or Win and press another key. Escape cancels.'
        )
    })

    it('says where a login entry was switched off, and why there is none', async () => {
        const view = render(<ReachSettings host={host({ login: 'blocked' }).fake} />)
        expect(await screen.findByText(/Settings, Apps, Startup/)).toBeInTheDocument()
        view.unmount()
        render(<ReachSettings host={host({ login: null }).fake} />)
        expect(await screen.findByText(/Not available for this copy/)).toBeInTheDocument()
    })
})
