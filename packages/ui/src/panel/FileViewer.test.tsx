import { render, screen } from '@testing-library/react'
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
