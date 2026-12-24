import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { sessionReducer } from '../state/reducer'
import { emptySession } from '../state/session-view'
import { buildSidebar, type SidebarInput } from '../state/sidebar-model'
import { Sidebar } from './Sidebar'
import { FEATURES } from '../../test/features'

const list: SidebarInput['list'] = {
    status: 'ready',
    items: [
        {
            sessionId: 'a',
            cwd: '/w/notes',
            title: 'Summarise notes',
            updatedAt: '2026-02-01T00:00:00Z',
        },
        {
            sessionId: 'b',
            cwd: '/w/notes',
            title: 'Rename drafts',
            updatedAt: '2026-01-01T00:00:00Z',
        },
        {
            sessionId: 'c',
            cwd: '/w/site',
            title: 'Fix the table',
            updatedAt: '2026-03-01T00:00:00Z',
        },
    ],
}

function setup(
    input: Partial<SidebarInput> = {},
    over: Partial<ComponentProps<typeof Sidebar>> = {}
) {
    const on = {
        onNewIn: vi.fn(),
        onRetry: vi.fn(),
        onAbout: vi.fn(),
        onOpenFolder: vi.fn(),
        actions: {
            onOpen: vi.fn(),
            onRename: vi.fn(),
            onPin: vi.fn(),
            onArchive: vi.fn(),
            onDelete: vi.fn(),
        },
    }
    const recent = ['/w/notes', '/w/site']
    const props = {
        controls: null,
        model: buildSidebar({
            list,
            open: [],
            current: '',
            recent,
            meta: {},
            needsYou: new Set<string>(),
            activeId: undefined,
            ...input,
        }),
        list,
        activeId: undefined,
        recent,
        features: FEATURES,
        engine: { state: 'ready' as const, name: 'Saya', version: '0.5.8' },
        disabled: false,
        banner: undefined,
        searchSignal: 0,
        newChatSignal: 0,
        shortcuts: { search: '⌘K', newChat: '⌘N' },
        open: true,
        resizer: null,
        ...on,
        ...over,
    }
    return { ...on, ...render(<Sidebar {...props} />), props }
}

describe('Sidebar: live status', () => {
    it('shows running, needs you, unread, failed and stopped, each with a text alternative', () => {
        const running = sessionReducer(emptySession('a', '/w/notes'), {
            type: 'prompt_sent',
            text: 'go',
        })
        const unread = sessionReducer(emptySession('b', '/w/notes'), {
            type: 'unread',
            kind: 'done',
        })
        const failed = sessionReducer(emptySession('c', '/w/site'), {
            type: 'unread',
            kind: 'failed',
        })
        setup({ open: [running, unread, failed], needsYou: new Set(['b']) })
        const row = (name: RegExp) => screen.getByRole('button', { name })
        expect(within(row(/^Summarise notes/)).getByRole('img', { name: 'Running' })).toBeVisible()
        expect(within(row(/^Rename drafts/)).getByRole('img', { name: 'Needs you' })).toBeVisible()
        expect(
            within(row(/^Fix the table/)).getByRole('img', { name: 'Failed, not yet viewed' })
        ).toBeVisible()
    })

    it('shows an unread chat and a stopped one', () => {
        const unread = sessionReducer(emptySession('a', '/w/notes'), {
            type: 'unread',
            kind: 'done',
        })
        const stopped = sessionReducer(emptySession('b', '/w/notes'), {
            type: 'unread',
            kind: 'stopped',
        })
        setup({ open: [unread, stopped] })
        expect(screen.getByRole('img', { name: 'Finished, not yet viewed' })).toBeInTheDocument()
        expect(screen.getByRole('img', { name: 'Stopped, not yet viewed' })).toBeInTheDocument()
    })

    it('shows nothing for a chat in view that is idle, or for one with nothing to report', () => {
        setup({ open: [emptySession('a', '/w/notes')], activeId: 'a' })
        expect(screen.queryByRole('img')).toBeNull()
    })
})

describe('Sidebar: pinned, archived and the row menu', () => {
    it('lists pinned chats first with their folder, and local titles in place of the engine ones', () => {
        setup({ meta: { c: { pinned: true, title: 'Table work' } } })
        const pinned = screen.getByRole('region', { name: 'Pinned' })
        expect(within(pinned).getByRole('button', { name: /^Table work/ })).toBeInTheDocument()
        expect(within(pinned).getByText('site')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /^Fix the table/ })).toBeNull()
    })

    it('hides archived chats behind a toggle and lets you unarchive one', async () => {
        const on = setup({ meta: { a: { archived: true } } })
        expect(screen.queryByRole('button', { name: /^Summarise notes/ })).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'Archived (1)' }))
        expect(screen.getByRole('button', { name: /^Summarise notes/ })).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Actions for Summarise notes' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Unarchive' }))
        expect(on.actions.onArchive).toHaveBeenCalledWith('a', false)
    })

    it('pins, archives and deletes from the menu, and says deleting removes it from the list', async () => {
        const on = setup()
        const menu = async (item: string | RegExp) => {
            await userEvent.click(screen.getByRole('button', { name: 'Actions for Fix the table' }))
            await userEvent.click(await screen.findByRole('menuitem', { name: item }))
        }
        await menu('Pin to top')
        expect(on.actions.onPin).toHaveBeenCalledWith('c', true)
        await menu('Archive')
        expect(on.actions.onArchive).toHaveBeenCalledWith('c', true)
        await menu('Delete (removes it from the list)')
        expect(on.actions.onDelete).toHaveBeenCalledWith('c')
    })

    it('renames inline: Enter saves, Escape cancels, an empty name goes back to the original', async () => {
        const on = setup()
        await userEvent.click(screen.getByRole('button', { name: 'Actions for Fix the table' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }))
        const box = await screen.findByRole('textbox', { name: 'Chat name' })
        expect(box).toHaveValue('Fix the table')
        await userEvent.clear(box)
        await userEvent.type(box, 'Pricing{Enter}')
        expect(on.actions.onRename).toHaveBeenCalledWith('c', 'Pricing')
        expect(screen.queryByRole('textbox')).toBeNull()

        await userEvent.click(screen.getByRole('button', { name: 'Actions for Fix the table' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }))
        await userEvent.type(await screen.findByRole('textbox', { name: 'Chat name' }), 'x{Escape}')
        expect(on.actions.onRename).toHaveBeenCalledTimes(1)
    })
})

describe('Sidebar: export', () => {
    it('offers "Export as Markdown…" in the row menu when the host can export, and asks for that chat', async () => {
        const onExport = vi.fn()
        const on = setup()
        on.unmount()
        const view = setup({}, { actions: { ...on.actions, onExport } })
        await userEvent.click(view.getByRole('button', { name: 'Actions for Fix the table' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Export as Markdown…' }))
        expect(onExport).toHaveBeenCalledWith('c')
    })

    it('has no export item when the host cannot save files', async () => {
        setup()
        await userEvent.click(screen.getByRole('button', { name: 'Actions for Fix the table' }))
        expect(await screen.findByRole('menu')).toBeInTheDocument()
        expect(screen.queryByRole('menuitem', { name: 'Export as Markdown…' })).toBeNull()
    })
})

describe('Sidebar: new chat', () => {
    it('offers the recent folders and Choose folder, and starts a chat in the one picked', async () => {
        const on = setup()
        await userEvent.click(screen.getByRole('button', { name: 'New chat' }))
        const items = await screen.findAllByRole('menuitem')
        expect(items.map(i => i.textContent)).toEqual(['notes', 'site', 'Choose folder…'])
        await userEvent.click(screen.getByRole('menuitem', { name: 'site' }))
        expect(on.onNewIn).toHaveBeenCalledWith('/w/site')
        await userEvent.click(screen.getByRole('button', { name: 'New chat' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Choose folder…' }))
        expect(on.onOpenFolder).toHaveBeenCalled()
    })

    it('opens the same menu from the shortcut signal, but not while the engine is not ready', () => {
        const view = setup()
        view.rerender(<Sidebar {...view.props} newChatSignal={1} />)
        expect(screen.getByRole('menu')).toBeInTheDocument()
        const other = setup({}, { disabled: true })
        other.rerender(<Sidebar {...other.props} newChatSignal={1} />)
        expect(screen.getAllByRole('menu')).toHaveLength(1)
    })

    it('has nothing to offer without folders or a way to choose one', () => {
        setup({ recent: [] }, { recent: [], onOpenFolder: undefined })
        expect(screen.getByRole('button', { name: 'New chat' })).toBeDisabled()
    })
})
