import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChangedFile } from '../state/selectors'
import { ChangesPane } from './ChangesPane'

const file = (path: string, newText: string): ChangedFile => ({
    toolId: `t-${path}`,
    path,
    status: 'completed',
    oldText: null,
    newText,
    added: 1,
    removed: 0,
})

const scrollIntoView = vi.fn()
beforeEach(() => {
    scrollIntoView.mockClear()
    Element.prototype.scrollIntoView = scrollIntoView
})

describe('ChangesPane: this chat', () => {
    it('shows a long diff in full, with no cut', () => {
        const many = Array.from({ length: 450 }, (_, i) => `line ${i}`).join('\n')
        render(<ChangesPane files={[file('/w/big.md', many)]} />)
        expect(screen.getByText('line 449')).toBeInTheDocument()
        expect(screen.queryByText(/Showing the first/)).toBeNull()
    })

    it('brings the requested file into view and marks it', () => {
        const files = [file('/w/a.md', 'a\n'), file('/w/b.md', 'b\n')]
        render(<ChangesPane files={files} request={{ path: '/w/b.md', seq: 1 }} />)
        const marked = screen.getByRole('figure', { name: 'Changes to /w/b.md' }).closest('li')
        expect(marked).toHaveAttribute('data-focused', 'true')
        expect(
            screen.getByRole('figure', { name: 'Changes to /w/a.md' }).closest('li')
        ).not.toHaveAttribute('data-focused')
        expect(scrollIntoView).toHaveBeenCalledTimes(1)
    })

    it('does the same again for a second request for the same file', () => {
        const files = [file('/w/a.md', 'a\n')]
        const { rerender } = render(
            <ChangesPane files={files} request={{ path: '/w/a.md', seq: 1 }} />
        )
        rerender(<ChangesPane files={files} request={{ path: '/w/a.md', seq: 2 }} />)
        expect(scrollIntoView).toHaveBeenCalledTimes(2)
    })

    it('does nothing for a file the chat did not edit', () => {
        render(
            <ChangesPane files={[file('/w/a.md', 'a\n')]} request={{ path: '/w/zzz.md', seq: 1 }} />
        )
        expect(scrollIntoView).not.toHaveBeenCalled()
    })
})

describe('a chat that edited nothing', () => {
    it('says where changes made by commands are listed, when the folder has git', () => {
        const git = { status: vi.fn(async () => new Promise<never>(() => {})) } as never
        render(<ChangesPane files={[]} git={{ host: git, folder: '/w', refreshKey: 0 }} />)
        expect(screen.getByText(/Changes made by commands/)).toBeInTheDocument()
    })

    it('says nothing about them without git', () => {
        render(<ChangesPane files={[]} />)
        expect(screen.queryByText(/Changes made by commands/)).toBeNull()
    })
})
