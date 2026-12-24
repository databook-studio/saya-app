import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TrayBridge, trayStateOf } from './TrayBridge'
import type { TrayAction, TrayHost } from './types'

function fakeTray() {
    let handler: ((action: TrayAction) => void) | undefined
    const tray: TrayHost = {
        setState: vi.fn(),
        setVisible: vi.fn(),
        onAction: vi.fn(h => {
            handler = h
            return () => {
                handler = undefined
            }
        }),
    }
    return { tray, fire: (action: TrayAction) => handler?.(action) }
}

const props = (over: Partial<Parameters<typeof TrayBridge>[0]> = {}) => ({
    tray: undefined,
    visible: true,
    running: [] as string[],
    needsYou: 0,
    onNewChat: vi.fn(),
    onStop: vi.fn(),
    container: null,
    ...over,
})

describe('trayStateOf', () => {
    it('is needs-you before running before idle', () => {
        expect(trayStateOf(0, 0)).toBe('idle')
        expect(trayStateOf(2, 0)).toBe('running')
        expect(trayStateOf(2, 1)).toBe('needs_you')
        expect(trayStateOf(0, 1)).toBe('needs_you')
    })
})

describe('TrayBridge', () => {
    it('does nothing and renders nothing without a host tray', () => {
        const { container } = render(<TrayBridge {...props()} />)
        expect(container).toBeEmptyDOMElement()
    })

    it('tells the host the state on every change, once per change', () => {
        const { tray } = fakeTray()
        const { rerender } = render(<TrayBridge {...props({ tray })} />)
        rerender(<TrayBridge {...props({ tray, running: ['a'] })} />)
        rerender(<TrayBridge {...props({ tray, running: ['a', 'b'] })} />)
        rerender(<TrayBridge {...props({ tray, running: ['a', 'b'], needsYou: 1 })} />)
        expect(vi.mocked(tray.setState).mock.calls).toEqual([['idle'], ['running'], ['needs_you']])
    })

    it('follows the setting for whether the icon shows', () => {
        const { tray } = fakeTray()
        const { rerender } = render(<TrayBridge {...props({ tray, visible: false })} />)
        rerender(<TrayBridge {...props({ tray, visible: true })} />)
        expect(vi.mocked(tray.setVisible).mock.calls).toEqual([[false], [true]])
    })

    it('opens a new chat from the menu', () => {
        const { tray, fire } = fakeTray()
        const onNewChat = vi.fn()
        render(<TrayBridge {...props({ tray, onNewChat })} />)
        fire('new-chat')
        expect(onNewChat).toHaveBeenCalledTimes(1)
    })

    it('asks once before stopping every running chat, and stops nothing on cancel', async () => {
        const { tray, fire } = fakeTray()
        const onStop = vi.fn()
        render(<TrayBridge {...props({ tray, onStop, running: ['a', 'b'] })} />)
        fire('stop-all')
        expect(await screen.findByText('Stop all running chats?')).toBeInTheDocument()
        expect(onStop).not.toHaveBeenCalled()
        await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
        expect(onStop).not.toHaveBeenCalled()
        fire('stop-all')
        await userEvent.click(await screen.findByRole('button', { name: 'Stop 2 chats' }))
        expect(onStop.mock.calls).toEqual([['a'], ['b']])
        expect(screen.queryByText('Stop all running chats?')).not.toBeInTheDocument()
    })

    it('does not ask when nothing is running', () => {
        const { tray, fire } = fakeTray()
        render(<TrayBridge {...props({ tray })} />)
        fire('stop-all')
        expect(screen.queryByText('Stop all running chats?')).not.toBeInTheDocument()
    })

    it('stops listening when it goes away', () => {
        const { tray, fire } = fakeTray()
        const onNewChat = vi.fn()
        const { unmount } = render(<TrayBridge {...props({ tray, onNewChat })} />)
        unmount()
        fire('new-chat')
        expect(onNewChat).not.toHaveBeenCalled()
    })
})
