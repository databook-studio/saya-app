import type { AcpClient } from '@saya/acp-client'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, scriptedSetup } from '../../test/fake-engine'
import { ChatShell, type ChatShellProps } from './ChatShell'

const base = { openExternal: vi.fn() }

async function mount(
    over: Partial<ChatShellProps> = {},
    setup: { client: AcpClient } = scriptedSetup(1)
) {
    const view = render(
        <ChatShell client={setup.client} workspace="/work/notes" host={base} {...over} />
    )
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Message' })).toBeEnabled())
    const root = view.container.querySelector('.saya-root')!
    return { ...view, ...setup, root }
}

const say = (text: string) =>
    userEvent.type(screen.getByRole('textbox', { name: 'Message' }), `${text}{Enter}`)
const press = (init: KeyboardEventInit) => fireEvent.keyDown(window, init)

describe('ChatShell: frame', () => {
    it('has a navigation, a main and a complementary landmark, and a titled header', async () => {
        await mount()
        expect(screen.getByRole('navigation', { name: 'Sessions' })).toBeInTheDocument()
        expect(screen.getByRole('main', { name: 'Chat' })).toBeInTheDocument()
        expect(screen.getByRole('heading', { level: 1, name: 'New chat' })).toBeInTheDocument()
        expect(screen.getByRole('log', { name: 'Conversation' })).toBeInTheDocument()
    })

    it('starts with the panel closed, or open at the pane the host asked for', async () => {
        const closed = await mount()
        expect(closed.root).toHaveAttribute('data-panel', 'closed')
        closed.unmount()
        const open = await mount({ initialPane: 'tasks' }, scriptedSetup(1))
        expect(open.root).toHaveAttribute('data-panel', 'open')
        expect(screen.getByRole('heading', { name: 'Tasks' })).toBeInTheDocument()
    })

    it('opens the launcher for "launcher"', async () => {
        await mount({ initialPane: 'launcher' })
        expect(screen.getByRole('list', { name: 'Panes' })).toBeInTheDocument()
    })

    it('toggles the sidebar and the panel from the keyboard shortcuts', async () => {
        const { root } = await mount()
        press({ code: 'KeyB', metaKey: true })
        expect(root).toHaveAttribute('data-sidebar', 'closed')
        press({ code: 'KeyB', metaKey: true })
        expect(root).toHaveAttribute('data-sidebar', 'open')
        press({ code: 'KeyB', metaKey: true, altKey: true })
        expect(root).toHaveAttribute('data-panel', 'open')
        press({ code: 'KeyB', metaKey: true, altKey: true })
        expect(root).toHaveAttribute('data-panel', 'closed')
    })

    it('opens Changes, Tasks and Activity from their shortcuts, and closes on a repeat', async () => {
        const { root } = await mount()
        press({ code: 'KeyD', metaKey: true, shiftKey: true })
        expect(screen.getByRole('heading', { name: 'Changes' })).toBeInTheDocument()
        press({ code: 'KeyT', metaKey: true, shiftKey: true })
        expect(screen.getByRole('heading', { name: 'Tasks' })).toBeInTheDocument()
        press({ code: 'KeyA', metaKey: true, shiftKey: true })
        expect(screen.getByRole('heading', { name: 'Activity' })).toBeInTheDocument()
        press({ code: 'KeyA', metaKey: true, shiftKey: true })
        expect(root).toHaveAttribute('data-panel', 'closed')
    })

    it('opens and focuses the chat search from its shortcut, even when the sidebar is closed', async () => {
        await mount()
        press({ code: 'KeyB', metaKey: true })
        press({ code: 'KeyK', metaKey: true })
        expect(await screen.findByRole('searchbox', { name: 'Search chats' })).toHaveFocus()
    })

    it('resizes the panes from the keyboard through the separators', async () => {
        const { root } = await mount({ initialPane: 'launcher' })
        const bar = screen.getByRole('separator', { name: 'Resize sidebar' })
        bar.focus()
        await userEvent.keyboard('{ArrowRight}')
        expect(root.getAttribute('style')).toContain('--saya-sidebar-w: 276px')
        const panel = screen.getByRole('separator', { name: 'Resize panel' })
        panel.focus()
        await userEvent.keyboard('{ArrowLeft}')
        expect(root.getAttribute('style')).toContain('--saya-panel-w: 416px')
    })

    it('expands the panel to its widest and back', async () => {
        const { root } = await mount({ initialPane: 'launcher' })
        await userEvent.click(screen.getByRole('button', { name: 'Expand panel' }))
        expect(root.getAttribute('style')).toContain('--saya-panel-w: 640px')
        await userEvent.click(screen.getByRole('button', { name: 'Expand panel' }))
        expect(root.getAttribute('style')).toContain('--saya-panel-w: 400px')
    })

    it('fills the side panel from what the engine reported in a turn', async () => {
        await mount()
        await say('update the summary')
        await userEvent.click(await screen.findByRole('button', { name: 'Allow once' }))
        await screen.findByText('All 3 tasks are done.')
        press({ code: 'KeyD', metaKey: true, shiftKey: true })
        const panel = within(screen.getByRole('complementary', { name: 'Side panel' }))
        expect(
            panel.getByRole('figure', { name: 'Changes to /work/notes/summary.md' })
        ).toBeInTheDocument()
        press({ code: 'KeyT', metaKey: true, shiftKey: true })
        expect(screen.getByText('3 of 3 done')).toBeInTheDocument()
        press({ code: 'KeyA', metaKey: true, shiftKey: true })
        const tools = within(screen.getByRole('list', { name: 'Tool calls' })).getAllByRole(
            'article'
        )
        expect(tools.map(t => t.getAttribute('aria-label'))).toEqual([
            'Tool call: Read notes.md',
            'Tool call: Ran grep -n "Launch" notes.md',
            'Tool call: Edit summary.md',
        ])
    })

    it('shows the approval inline, and flags the chat in the sidebar when you look at another one', async () => {
        await mount()
        await say('update the summary')
        const card = await screen.findByRole('alertdialog', { name: 'Approval needed' })
        expect(card.closest('[role="log"]')).not.toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'New chat' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'notes' }))
        expect(screen.queryByRole('alertdialog')).toBeNull()
        expect(screen.getByRole('img', { name: 'Needs you' })).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: /^update the summary/i }))
        expect(
            await screen.findByRole('alertdialog', { name: 'Approval needed' })
        ).toBeInTheDocument()
        // Escape on the sidebar leaves it waiting; from inside the card it rejects.
        await userEvent.keyboard('{Escape}')
        expect(screen.getByRole('alertdialog', { name: 'Approval needed' })).toBeInTheDocument()
        screen.getByRole('button', { name: 'Reject' }).focus()
        await userEvent.keyboard('{Escape}')
        await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    })

    it('opens the environment and context popover from the header and from the ring', async () => {
        await mount()
        await say('update the summary')
        await userEvent.click(await screen.findByRole('button', { name: 'Allow once' }))
        await screen.findByText('All 3 tasks are done.')
        await userEvent.click(screen.getByRole('button', { name: 'Environment and context' }))
        expect(await screen.findByText('35% used')).toBeInTheDocument()
        await userEvent.keyboard('{Escape}')
        await waitFor(() => expect(screen.queryByText('35% used')).toBeNull())
        await userEvent.click(screen.getByRole('button', { name: 'Context: 35% used' }))
        expect(await screen.findByText('35% used')).toBeInTheDocument()
    })

    it('goes back and forward through the chats visited', async () => {
        await mount()
        await userEvent.click(
            await screen.findByRole('button', { name: /^Summarise the meeting notes/ })
        )
        await screen.findByText(/The launch moved to/)
        await userEvent.click(screen.getByRole('button', { name: /^Rename the draft files/ }))
        await screen.findByText(/I renamed/)
        await userEvent.click(screen.getAllByRole('button', { name: 'Back' })[0]!)
        expect(await screen.findByText(/The launch moved to/)).toBeInTheDocument()
        await userEvent.click(screen.getAllByRole('button', { name: 'Forward' })[0]!)
        expect(await screen.findByText(/I renamed/)).toBeInTheDocument()
    })

    it('starts a chat in another folder from its heading', async () => {
        await mount()
        await userEvent.click(screen.getByRole('button', { name: 'New chat in launch-site' }))
        expect(
            screen.getByText('Ask a question or give SAYA a task in launch-site.')
        ).toBeInTheDocument()
    })

    it('shows the host banner and the folder row, and offers the file manager when the host can', async () => {
        const action = vi.fn()
        const revealPath = vi.fn()
        await mount({
            host: {
                ...base,
                banner: { label: 'Relaunch to update', onAction: action },
                revealPath,
            },
        })
        await userEvent.click(screen.getByRole('button', { name: 'Relaunch to update' }))
        expect(action).toHaveBeenCalled()
        await userEvent.click(screen.getByRole('button', { name: 'Environment and context' }))
        await userEvent.click(await screen.findByRole('button', { name: 'Show in file manager' }))
        expect(revealPath).toHaveBeenCalledWith('/work/notes')
    })

    it('opens the about dialog from the More menu', async () => {
        await mount()
        await userEvent.click(screen.getByRole('button', { name: 'More' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'About SAYA' }))
        expect(await screen.findByRole('dialog', { name: 'About SAYA' })).toBeInTheDocument()
        await userEvent.keyboard('{Escape}')
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    })

    it('shows the app version, the engine and Beta on About when the host knows them', async () => {
        const info = async () => ({
            appVersion: '0.1.0',
            engineVersion: '0.5.10',
            build: 'release' as const,
        })
        await mount({ host: { ...base, about: { info } } })
        await userEvent.click(screen.getByRole('button', { name: 'More' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'About SAYA' }))
        const dialog = await screen.findByRole('dialog', { name: 'Settings' })
        expect(await within(dialog).findByText('0.1.0 Beta')).toBeInTheDocument()
        expect(within(dialog).getByText('0.5.10')).toBeInTheDocument()
    })

    it('starts a slash command from the + menu', async () => {
        await mount()
        await userEvent.click(screen.getByRole('button', { name: 'Add' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Slash commands' }))
        expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('/')
    })
})

describe('ChatShell: images', () => {
    it('attaches an image, shows its thumbnail, and sends it with the text', async () => {
        const setup = fakeSetup()
        setup.engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
        await mount({}, setup)
        await userEvent.click(screen.getByRole('button', { name: 'Add' }))
        await screen.findByRole('menuitem', { name: 'Attach files' })
        await userEvent.keyboard('{Escape}')
        const file = new File([new Uint8Array([1, 2, 3])], 'shot.png', { type: 'image/png' })
        await userEvent.upload(screen.getByLabelText('Choose files', { selector: 'input' }), file)
        expect(await screen.findByRole('img', { name: 'shot.png' })).toBeInTheDocument()
        await say('what is this')
        await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(1))
        const sent = setup.engine.received.find(f => f.method === 'session/prompt')
        expect((sent!.params as { prompt: { type: string }[] }).prompt.map(b => b.type)).toEqual([
            'text',
            'image',
        ])
        expect(screen.queryByRole('img', { name: 'shot.png' })).toBeNull()
        expect(await screen.findByText('Attached: shot.png')).toBeInTheDocument()
    })

    it('says why a file was refused', async () => {
        await mount({}, fakeSetup())
        const file = new File(['x'], 'notes.txt', { type: 'text/plain' })
        await userEvent.upload(screen.getByLabelText('Choose files', { selector: 'input' }), file, {
            applyAccept: false,
        })
        expect(
            await screen.findByText(/was not attached: this engine cannot take attached files\./)
        ).toBeInTheDocument()
    })
})
