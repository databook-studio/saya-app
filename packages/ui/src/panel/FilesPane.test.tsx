import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { FileContent, FilesHost } from './host-types'
import { FilesPane } from './FilesPane'

function host(
    read: (path: string) => FileContent | Error
): FilesHost & { list: ReturnType<typeof vi.fn> } {
    const listings: Record<string, { name: string; dir: boolean }[]> = {
        '': [
            { name: 'src', dir: true },
            { name: 'a.md', dir: false },
        ],
        src: [{ name: 'main.rs', dir: false }],
    }
    return {
        list: vi.fn(async (_cwd: string, dir: string) => ({
            entries: listings[dir] ?? [],
            truncated: dir === 'src',
        })),
        read: async (_cwd, path) => {
            const out = read(path)
            if (out instanceof Error) throw out
            return out
        },
    }
}

describe('FilesPane: opening a file on request', () => {
    it('shows the requested file, and again for a later request of the same file', async () => {
        const read = vi.fn(() => ({ kind: 'text', text: 'rules', size: 5 }) as FileContent)
        const files = host(read)
        const { rerender } = render(<FilesPane files={files} folder="/w" />)
        await screen.findByRole('button', { name: /a\.md/ })
        rerender(<FilesPane files={files} folder="/w" request={{ path: 'AGENTS.md', seq: 1 }} />)
        await userEvent.click(await screen.findByRole('button', { name: 'Back to files' }))
        expect(read).toHaveBeenCalledWith('AGENTS.md')
        rerender(<FilesPane files={files} folder="/w" request={{ path: 'AGENTS.md', seq: 2 }} />)
        expect(await screen.findByRole('button', { name: 'Back to files' })).toBeInTheDocument()
    })
})

describe('FilesPane', () => {
    it('lists the root and loads a folder only when it is opened', async () => {
        const files = host(() => ({ kind: 'text', text: '', size: 0 }))
        render(<FilesPane files={files} folder="/w" />)
        expect(await screen.findByRole('button', { name: /a\.md/ })).toBeInTheDocument()
        expect(files.list).toHaveBeenCalledTimes(1)
        await userEvent.click(screen.getByRole('button', { name: /src/ }))
        expect(await screen.findByRole('button', { name: /main\.rs/ })).toBeInTheDocument()
        expect(files.list).toHaveBeenLastCalledWith('/w', 'src')
        expect(screen.getByText('Showing the first 1 entries.')).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: /src/ }))
        expect(screen.queryByRole('button', { name: /main\.rs/ })).not.toBeInTheDocument()
    })

    it('opens text with line numbers and offers copy, open and reveal on the absolute path', async () => {
        const files = host(() => ({ kind: 'text', text: 'one\ntwo\n', size: 8 }))
        const onReveal = vi.fn()
        const onOpenInEditor = vi.fn()
        const writeText = vi.fn()
        Object.assign(navigator, { clipboard: { writeText } })
        render(
            <FilesPane
                files={files}
                folder="/w/"
                onReveal={onReveal}
                onOpenInEditor={onOpenInEditor}
            />
        )
        await userEvent.click(await screen.findByRole('button', { name: /a\.md/ }))
        const code = await screen.findByLabelText('File contents')
        expect(code.textContent).toBe('1one2two')
        await userEvent.click(screen.getByRole('button', { name: 'Open in editor' }))
        await userEvent.click(screen.getByRole('button', { name: 'Reveal in file manager' }))
        await userEvent.click(screen.getByRole('button', { name: 'Copy path' }))
        expect(onOpenInEditor).toHaveBeenCalledWith('/w/a.md')
        expect(onReveal).toHaveBeenCalledWith('/w/a.md')
        expect(writeText).toHaveBeenCalledWith('/w/a.md')
        await userEvent.click(screen.getByRole('button', { name: 'Back to files' }))
        expect(await screen.findByRole('list', { name: 'Files' })).toBeInTheDocument()
    })

    it('says what is not text, reports oversize and shows read errors as text', async () => {
        const answers: Record<string, FileContent | Error> = {
            'a.md': { kind: 'binary', size: 3 },
        }
        const files = host(path => answers[path] ?? new Error('could not read the file'))
        render(<FilesPane files={files} folder="/w" />)
        await userEvent.click(await screen.findByRole('button', { name: /a\.md/ }))
        expect(await screen.findByText('Not a text file · 1 KB')).toBeInTheDocument()
        answers['a.md'] = { kind: 'too_large', size: 3 * 1024 * 1024 }
        await userEvent.click(screen.getByRole('button', { name: 'Back to files' }))
        await userEvent.click(await screen.findByRole('button', { name: /a\.md/ }))
        expect(await screen.findByText(/3072 KiB/)).toBeInTheDocument()
        answers['a.md'] = new Error('could not read the file')
        await userEvent.click(screen.getByRole('button', { name: 'Back to files' }))
        await userEvent.click(await screen.findByRole('button', { name: /a\.md/ }))
        await waitFor(() => expect(screen.getByText('could not read the file')).toBeInTheDocument())
    })

    it('hides open and reveal when the host lacks them', async () => {
        render(<FilesPane files={host(() => ({ kind: 'text', text: 'x', size: 1 }))} folder="/w" />)
        await userEvent.click(await screen.findByRole('button', { name: /a\.md/ }))
        await screen.findByLabelText('File contents')
        expect(screen.queryByRole('button', { name: 'Open in editor' })).not.toBeInTheDocument()
        expect(
            screen.queryByRole('button', { name: 'Reveal in file manager' })
        ).not.toBeInTheDocument()
    })
})
