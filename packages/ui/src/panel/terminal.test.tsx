import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TerminalHost } from './host-types'
import { TerminalSessions } from './terminal-sessions'

const created: Array<{
    write: ReturnType<typeof vi.fn>
    feed: (d: string) => void
    resized: (c: number, r: number) => void
    disposed: boolean
    key?: (event: unknown) => boolean
}> = []

vi.mock('@xterm/xterm', () => ({
    Terminal: class {
        cols = 80
        rows = 24
        private input: (d: string) => void = () => undefined
        private resize: (s: { cols: number; rows: number }) => void = () => undefined
        handle = {
            write: vi.fn(),
            feed: (d: string) => this.input(d),
            resized: (c: number, r: number) => this.resize({ cols: c, rows: r }),
            disposed: false,
            key: undefined as ((event: unknown) => boolean) | undefined,
        }
        constructor() {
            created.push(this.handle)
        }
        loadAddon() {}
        open() {}
        hasSelection = () => false
        clearSelection() {}
        attachCustomKeyEventHandler(handler: (event: unknown) => boolean) {
            this.handle.key = handler
        }
        write = (d: string) => this.handle.write(d)
        onData(fn: (d: string) => void) {
            this.input = fn
            return { dispose() {} }
        }
        onResize(fn: (s: { cols: number; rows: number }) => void) {
            this.resize = fn
            return { dispose() {} }
        }
        dispose() {
            this.handle.disposed = true
        }
    },
}))
vi.mock('@xterm/addon-fit', () => ({
    FitAddon: class {
        fit() {}
    },
}))
vi.mock('@xterm/xterm/css/xterm.css', () => ({}))

const { TerminalPane } = await import('./TerminalPane')

function fakeHost() {
    const data = new Set<(id: string, d: string) => void>()
    const exits = new Set<(id: string) => void>()
    let n = 0
    const host = {
        open: vi.fn(async () => `t${++n}`),
        write: vi.fn(),
        resize: vi.fn(),
        close: vi.fn(),
        onData: (l: (id: string, d: string) => void) => (data.add(l), () => data.delete(l)),
        onExit: (l: (id: string) => void) => (exits.add(l), () => exits.delete(l)),
    }
    return {
        host: host as TerminalHost & typeof host,
        emit: (id: string, d: string) => data.forEach(l => l(id, d)),
        exit: (id: string) => exits.forEach(l => l(id)),
    }
}

beforeEach(() => {
    created.length = 0
})

describe('TerminalSessions', () => {
    it('holds output that arrives before a view attaches and replays it once', async () => {
        const { host, emit } = fakeHost()
        const s = new TerminalSessions(host)
        s.start()
        emit('t1', 'early ')
        emit('t1', 'output')
        const sink = vi.fn()
        s.attach('t1', sink)
        expect(sink).toHaveBeenCalledWith('early output')
        emit('t1', 'live')
        expect(sink).toHaveBeenLastCalledWith('live')
    })

    it('opens a tab per call, closes through the host and ignores output of a closed tab', async () => {
        const { host, emit } = fakeHost()
        const s = new TerminalSessions(host)
        s.start()
        await s.open('/w/notes')
        await s.open('/w/other/')
        expect(s.snapshot().map(t => t.label)).toEqual(['notes', 'other'])
        s.close('t1')
        expect(host.close).toHaveBeenCalledWith('t1')
        emit('t1', 'late')
        const sink = vi.fn()
        s.attach('t1', sink)
        expect(sink).not.toHaveBeenCalled()
        expect(s.snapshot().map(t => t.id)).toEqual(['t2'])
    })

    it('ensure opens exactly one first tab even when asked twice at once', async () => {
        const { host } = fakeHost()
        const s = new TerminalSessions(host)
        await Promise.all([s.ensure('/w'), s.ensure('/w')])
        expect(host.open).toHaveBeenCalledTimes(1)
        await s.ensure('/w')
        expect(host.open).toHaveBeenCalledTimes(1)
    })

    it('marks an exited tab and tells its view; stop kills every tab and stops listening', async () => {
        const { host, exit, emit } = fakeHost()
        const s = new TerminalSessions(host)
        s.start()
        await s.open('/w')
        const sink = vi.fn()
        s.attach('t1', sink)
        exit('t1')
        expect(sink).toHaveBeenCalledWith(expect.stringContaining('process exited'))
        expect(s.snapshot()[0]?.exited).toBe(true)
        s.stop()
        expect(host.close).toHaveBeenCalledWith('t1')
        expect(s.snapshot()).toEqual([])
        emit('t1', 'x')
        const again = vi.fn()
        s.attach('t1', again)
        expect(again).not.toHaveBeenCalled()
    })
})

describe('TerminalPane', () => {
    it('opens a first tab, wires keystrokes and size to its id and shows output', async () => {
        const { host, emit } = fakeHost()
        const sessions = new TerminalSessions(host)
        sessions.start()
        render(<TerminalPane host={host} sessions={sessions} folder="/w/notes" hidden={false} />)
        expect(await screen.findByRole('tab', { name: 'notes' })).toHaveAttribute(
            'aria-selected',
            'true'
        )
        await vi.waitFor(() => expect(created).toHaveLength(1))
        // Copy and paste stay with the webview off the Mac (see terminal-keys).
        expect(created[0]!.key).toBeTypeOf('function')
        act(() => emit('t1', 'hello'))
        expect(created[0]!.write).toHaveBeenCalledWith('hello')
        act(() => created[0]!.feed('ls\r'))
        expect(host.write).toHaveBeenCalledWith('t1', 'ls\r')
        act(() => created[0]!.resized(100, 30))
        expect(host.resize).toHaveBeenCalledWith('t1', 100, 30)
    })

    it('adds and closes tabs; closing disposes the view and kills the shell', async () => {
        const { host } = fakeHost()
        const sessions = new TerminalSessions(host)
        sessions.start()
        render(<TerminalPane host={host} sessions={sessions} folder="/w/a" hidden={false} />)
        await screen.findByRole('tab', { name: 'a' })
        await userEvent.click(screen.getByRole('button', { name: 'New terminal' }))
        await vi.waitFor(() => expect(screen.getAllByRole('tab')).toHaveLength(2))
        await vi.waitFor(() => expect(created).toHaveLength(2))
        await userEvent.click(screen.getAllByRole('button', { name: 'Close terminal a' })[0]!)
        expect(host.close).toHaveBeenCalled()
        await vi.waitFor(() => expect(created.some(c => c.disposed)).toBe(true))
    })

    it('does not open a shell while hidden and keeps tabs alive across hiding', async () => {
        const { host } = fakeHost()
        const sessions = new TerminalSessions(host)
        const { rerender } = render(
            <TerminalPane host={host} sessions={sessions} folder="/w" hidden />
        )
        expect(host.open).not.toHaveBeenCalled()
        rerender(<TerminalPane host={host} sessions={sessions} folder="/w" hidden={false} />)
        await screen.findByRole('tab', { name: 'w' })
        rerender(<TerminalPane host={host} sessions={sessions} folder="/w" hidden />)
        expect(host.close).not.toHaveBeenCalled()
    })

    it('reports a failed open as text', async () => {
        const { host } = fakeHost()
        host.open.mockRejectedValue(new Error('no'))
        const sessions = new TerminalSessions(host)
        render(<TerminalPane host={host} sessions={sessions} folder="/w" hidden={false} />)
        expect(await screen.findByText('Could not open a terminal here.')).toBeInTheDocument()
    })
})
