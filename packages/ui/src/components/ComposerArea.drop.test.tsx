import { act, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup } from '../../test/fake-engine'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

type Drop = { paths: string[]; x: number; y: number }

async function mount(resolve: ChatHost['resolveDropped']) {
    const setup = fakeSetup()
    let fire: ((drop: Drop) => void) | undefined
    const off = vi.fn()
    const host: ChatHost = {
        openExternal: vi.fn(),
        resolveDropped: resolve,
        onFilesDropped: handler => {
            fire = handler
            return off
        },
    }
    const view = render(<ChatShell client={setup.client} workspace="/work/notes" host={host} />)
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Message' })).toBeEnabled())
    // jsdom has no layout: the composer reports a fixed place.
    const area = view.container.querySelector('.saya-composer-wrap') as HTMLElement
    area.getBoundingClientRect = () =>
        ({ left: 100, right: 500, top: 400, bottom: 480, width: 400, height: 80 }) as DOMRect
    return { ...setup, drop: (d: Drop) => act(async () => void fire?.(d)), off, view }
}

const onComposer = { x: 200, y: 430 }

describe('ComposerArea: files dropped from the desktop', () => {
    it('turns dropped paths inside the chat folder into @-mentions', async () => {
        const resolve = vi.fn().mockResolvedValue({ inside: ['src/app.ts', 'docs'], outside: 0 })
        const s = await mount(resolve)
        await s.drop({ paths: ['/work/notes/src/app.ts', '/work/notes/docs'], ...onComposer })
        expect(resolve).toHaveBeenCalledWith('/work/notes', [
            '/work/notes/src/app.ts',
            '/work/notes/docs',
        ])
        const chips = await screen.findByRole('list', { name: 'Mentioned files' })
        expect(chips).toHaveTextContent('app.ts')
        expect(chips).toHaveTextContent('docs')
    })

    it('refuses paths outside the chat folder with a short notice and adds no folder', async () => {
        const resolve = vi.fn().mockResolvedValue({ inside: ['a.txt'], outside: 2 })
        const s = await mount(resolve)
        await s.drop({
            paths: ['/work/notes/a.txt', '/etc/hosts', '/Users/x/secret'],
            ...onComposer,
        })
        expect(await screen.findByText(/2 items outside it were not added/i)).toBeInTheDocument()
        expect(screen.getByRole('list', { name: 'Mentioned files' })).toHaveTextContent('a.txt')
    })

    it('ignores a drop that lands anywhere but on this composer', async () => {
        const resolve = vi.fn().mockResolvedValue({ inside: ['a.txt'], outside: 0 })
        const s = await mount(resolve)
        await s.drop({ paths: ['/work/notes/a.txt'], x: 50, y: 50 })
        expect(resolve).not.toHaveBeenCalled()
        expect(screen.queryByRole('list', { name: 'Mentioned files' })).toBeNull()
    })

    it('says so when the host cannot check the paths, and adds nothing', async () => {
        const resolve = vi
            .fn()
            .mockRejectedValue({ kind: 'denied', message: 'the folder is not an open workspace' })
        const s = await mount(resolve)
        await s.drop({ paths: ['/work/notes/a.txt'], ...onComposer })
        expect(await screen.findByText('the folder is not an open workspace')).toBeInTheDocument()
        expect(screen.queryByRole('list', { name: 'Mentioned files' })).toBeNull()
    })

    it('stops listening when the view goes away', async () => {
        const s = await mount(vi.fn())
        s.view.unmount()
        expect(s.off).toHaveBeenCalled()
    })
})
