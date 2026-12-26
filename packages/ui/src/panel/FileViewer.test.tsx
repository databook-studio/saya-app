import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FileViewer } from './FileViewer'

const show = (path: string) =>
    render(
        <FileViewer
            path={path}
            absolute={`/w/${path}`}
            read={async () => ({ kind: 'text', text: 'x', size: 1 })}
            onOpenInEditor={vi.fn()}
            onReveal={vi.fn()}
        />
    )

describe('a document in the viewer', () => {
    it.each([
        ['letter.docx', 'binary', 'Word document · 24 KB'],
        ['plan.pdf', 'text', 'PDF document · 24 KB'],
        ['talk.pptx', 'too_large', 'PowerPoint document · 24 KB'],
    ] as const)('shows %s by kind, size and Open, never its bytes', async (path, kind, words) => {
        const open = vi.fn()
        render(
            <FileViewer
                path={path}
                absolute={`/w/${path}`}
                read={async () => ({ kind, text: '%PDF-1.7 garbage', size: 24 * 1024 })}
                onOpenInEditor={open}
            />
        )
        expect(await screen.findByText(words)).toBeInTheDocument()
        expect(screen.queryByText(/garbage/)).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: `Open ${path}` }))
        expect(open).toHaveBeenCalledWith(`/w/${path}`)
    })

    it('offers no Open for one that can hold programs', async () => {
        render(
            <FileViewer
                path="a.docm"
                absolute="/w/a.docm"
                read={async () => ({ kind: 'binary', size: 1 })}
                onOpenInEditor={vi.fn()}
            />
        )
        await screen.findByText('Word document · 1 KB')
        expect(screen.queryByRole('button', { name: /Open/ })).toBeNull()
    })
})

describe('opening a file from the viewer', () => {
    it('offers it for a document', () => {
        show('notes.md')
        expect(screen.getByRole('button', { name: 'Open in editor' })).toBeInTheDocument()
    })

    it('offers only the file manager for a file the system would run', () => {
        show('build.command')
        expect(screen.queryByRole('button', { name: 'Open in editor' })).toBeNull()
        expect(screen.getByRole('button', { name: /file manager|Explorer/ })).toBeInTheDocument()
    })
})
