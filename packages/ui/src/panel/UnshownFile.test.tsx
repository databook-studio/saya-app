import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ChangesPane } from './ChangesPane'
import type { FileContent, GitHost } from './host-types'
import { isBinaryPatch } from './patch-lines'

const BINARY = [
    'diff --git a/out/letter.docx b/out/letter.docx',
    'new file mode 100644',
    'index 0000000..1111111',
    'Binary files /dev/null and b/out/letter.docx differ',
    '',
].join('\n')

const from = (read: () => Promise<FileContent>) => ({
    folder: '/w',
    files: { list: vi.fn(), read: vi.fn(read) },
    onOpenInEditor: vi.fn(),
})
const size = async (): Promise<FileContent> => ({ kind: 'binary', size: 5 * 1024 })
const made = {
    toolId: 't1',
    path: '/w/out/letter.docx',
    status: 'completed' as const,
    oldText: null,
    newText: '# Dear all',
    added: 1,
    removed: 0,
}

describe('a created document in the Changes pane', () => {
    it('shows what was written into it, with its size and Open', async () => {
        const reach = from(size)
        render(<ChangesPane files={[made]} from={reach} />)
        expect(screen.getByText('# Dear all')).toBeInTheDocument()
        await screen.findByText('Word document · 5 KB')
        expect(reach.files.read).toHaveBeenCalledWith('/w', 'out/letter.docx')
        await userEvent.click(screen.getByRole('button', { name: 'Open out/letter.docx' }))
        expect(reach.onOpenInEditor).toHaveBeenCalledWith('/w/out/letter.docx')
    })

    it('offers nothing to open when it is gone, or was not made', async () => {
        const gone = from(async () => Promise.reject(new Error('gone')))
        const { rerender } = render(<ChangesPane files={[made]} from={gone} />)
        await waitFor(() => expect(gone.files.read).toHaveBeenCalled())
        expect(screen.queryByRole('button', { name: /^Open/ })).toBeNull()
        rerender(<ChangesPane files={[{ ...made, status: 'failed' }]} from={from(size)} />)
        expect(screen.queryByText(/Word document/)).toBeNull()
    })

    it('takes the place of what git says of it in the working tree', async () => {
        const change = { path: 'out/letter.docx', status: 'U', added: null, removed: null }
        const host = {
            status: async () => ({ changes: [change], truncated: false }),
            diff: async () => ({ text: BINARY, truncated: false }),
        } as GitHost
        const git = { host, folder: '/w', refreshKey: 0 }
        render(<ChangesPane files={[]} git={git} from={from(size)} />)
        const tree = await screen.findByRole('region', { name: 'Working tree' })
        await userEvent.click(await within(tree).findByRole('button', { name: /letter\.docx/ }))
        expect(await within(tree).findByText('Word document · 5 KB')).toBeInTheDocument()
        expect(within(tree).queryByText(/Binary files/)).toBeNull()
    })
})

describe('isBinaryPatch', () => {
    it('is not fooled by a text file that says so', () => {
        expect(isBinaryPatch(BINARY)).toBe(true)
        expect(isBinaryPatch('@@ -0,0 +1 @@\n+Binary files a and b differ\n')).toBe(false)
        expect(isBinaryPatch('')).toBe(false)
    })
})
