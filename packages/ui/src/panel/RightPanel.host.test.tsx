import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ChatHost } from '../components/types'
import { fakeFiles, fakeGit, fakeTerminal } from '../dev/fake-workspace'
import type { PaneId } from '../frame'
import { emptySession } from '../state/session-view'
import type { SessionView } from '../state/types'
import { RightPanel } from './RightPanel'

vi.mock('@xterm/xterm', () => ({
    Terminal: class {
        loadAddon() {}
        open() {}
        attachCustomKeyEventHandler() {}
        write() {}
        onData() {
            return { dispose() {} }
        }
        onResize() {
            return { dispose() {} }
        }
        dispose() {}
    },
}))
vi.mock('@xterm/addon-fit', () => ({
    FitAddon: class {
        fit() {}
    },
}))
vi.mock('@xterm/xterm/css/xterm.css', () => ({}))

const base = (): ChatHost => ({ openExternal: () => undefined })
const idle = emptySession('s', '/w')
const running: SessionView = { ...idle, turn: { status: 'running' } }

function panel(pane: PaneId | null, host: ChatHost, session: SessionView = idle) {
    const props = {
        open: true,
        pane,
        session,
        host,
        folder: '/w',
        onOpenPane: vi.fn(),
        onLauncher: vi.fn(),
        onExpand: vi.fn(),
        onHide: vi.fn(),
        resizer: <i />,
    }
    const view = render(<RightPanel {...props} />)
    return {
        ...view,
        props,
        again: (next: Partial<typeof props>) => view.rerender(<RightPanel {...props} {...next} />),
    }
}

describe('RightPanel with host panes', () => {
    it('hides the Files and Terminal rows when the host cannot supply them', () => {
        panel(null, base())
        const names = within(screen.getByRole('list', { name: 'Panes' })).getAllByRole('button')
        expect(names.map(b => b.textContent)).toEqual(['Changes⇧⌘D', 'Tasks⇧⌘T', 'Activity⇧⌘A'])
    })

    it('offers Files and Terminal with their shortcuts when the host has them', async () => {
        const { props } = panel(null, { ...base(), files: fakeFiles, terminal: fakeTerminal() })
        const names = within(screen.getByRole('list', { name: 'Panes' })).getAllByRole('button')
        expect(names.map(b => b.textContent)).toEqual([
            'Changes⇧⌘D',
            'Tasks⇧⌘T',
            'Activity⇧⌘A',
            'Files⇧⌘F',
            'Terminal⌃`',
        ])
        await userEvent.click(screen.getByRole('button', { name: /Files/ }))
        expect(props.onOpenPane).toHaveBeenCalledWith('files')
    })

    it('shows the folder tree in the Files pane and routes open and reveal to the host', async () => {
        const host = { ...base(), files: fakeFiles, openInEditor: vi.fn(), revealPath: vi.fn() }
        panel('files', host)
        await userEvent.click(await screen.findByRole('button', { name: /README\.md/ }))
        await userEvent.click(await screen.findByRole('button', { name: 'Open in editor' }))
        await userEvent.click(screen.getByRole('button', { name: 'Reveal in file manager' }))
        expect(host.openInEditor).toHaveBeenCalledWith('/w/README.md')
        expect(host.revealPath).toHaveBeenCalledWith('/w/README.md')
    })

    it('adds the git working tree to Changes and reads it again when a turn ends', async () => {
        const status = vi.fn(fakeGit.status)
        const host = { ...base(), git: { ...fakeGit, status } }
        const { again } = panel('changes', host, running)
        await screen.findByText('notes/summary.md')
        expect(status).toHaveBeenCalledTimes(1)
        again({ session: idle })
        await vi.waitFor(() => expect(status).toHaveBeenCalledTimes(2))
        again({ session: idle })
        expect(status).toHaveBeenCalledTimes(2)
    })

    it('shows only the chat edits in Changes without a git host', () => {
        panel('changes', base())
        expect(screen.queryByRole('region', { name: 'Working tree' })).not.toBeInTheDocument()
        expect(screen.getByText('No files were changed in this chat.')).toBeInTheDocument()
    })

    it('keeps a terminal alive while another pane shows, and ends it with the panel', async () => {
        const terminal = fakeTerminal()
        const close = vi.spyOn(terminal, 'close')
        const host = { ...base(), terminal }
        const { again, unmount } = panel('terminal', host)
        await screen.findByRole('tab', { name: 'w' })
        again({ pane: 'tasks' })
        expect(screen.getByRole('tab', { name: 'w', hidden: true })).toBeInTheDocument()
        expect(close).not.toHaveBeenCalled()
        unmount()
        expect(close).toHaveBeenCalledTimes(1)
    })
})
