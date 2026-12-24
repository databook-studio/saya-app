import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FileActions, type FileHost } from './FileActions'

const show = (host: FileHost, path = '/cfg/MEMORY.md') =>
    render(
        <FileActions
            path={path}
            folder="/w"
            host={host}
            openLabel="Open MEMORY.md"
            subject="MEMORY.md"
        />
    )

const open = () => screen.queryByRole('button', { name: 'Open MEMORY.md' })

describe('a file the engine keeps outside the chat folder', () => {
    it('asks first, then opens', async () => {
        const openEngineFile = vi.fn(async () => 'ready' as const)
        show({ openEngineFile })
        await waitFor(() => expect(openEngineFile).toHaveBeenCalledWith('/cfg/MEMORY.md', true))
        await userEvent.click(open()!)
        expect(openEngineFile).toHaveBeenLastCalledWith('/cfg/MEMORY.md', false)
    })

    it('is off while nothing is saved', async () => {
        show({ openEngineFile: async () => 'missing' })
        expect(await screen.findByText('Nothing saved yet')).toBeInTheDocument()
        expect(open()).toBeDisabled()
    })

    it('leaves Copy path with the reason when the host refuses', async () => {
        show({
            openEngineFile: async () => {
                throw new Error('it is a link, and links are not opened from here')
            },
        })
        expect(await screen.findByText(/links are not opened/)).toBeInTheDocument()
        expect(open()).toBeNull()
        expect(screen.getByRole('button', { name: 'Copy path of MEMORY.md' })).toBeEnabled()
    })

    it('says why when the open itself fails', async () => {
        show({
            openEngineFile: async (_path, check) => {
                if (check) return 'ready'
                throw new Error('could not open it')
            },
        })
        await userEvent.click(open()!)
        expect(await screen.findByText('could not open it')).toBeInTheDocument()
    })

    it('asks nothing about a file in the chat folder', () => {
        const host = { openInEditor: vi.fn(), openEngineFile: vi.fn() }
        show(host, '/w/notes.md')
        expect(host.openEngineFile).not.toHaveBeenCalled()
    })
})
