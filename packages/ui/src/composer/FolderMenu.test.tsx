import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FolderMenu } from './FolderMenu'

describe('FolderMenu', () => {
    it('in a new chat lists recent folders and Choose folder…', async () => {
        const onFolder = vi.fn()
        const onChoose = vi.fn()
        render(
            <FolderMenu
                folder="/w/notes"
                recent={['/w/notes', '/w/site']}
                started={false}
                onFolder={onFolder}
                onChoose={onChoose}
            />
        )
        await userEvent.click(screen.getByRole('button', { name: 'Folder: notes' }))
        expect(screen.getByRole('menuitem', { name: 'notes' })).toHaveAttribute(
            'aria-disabled',
            'true'
        )
        await userEvent.click(screen.getByRole('menuitem', { name: 'site' }))
        expect(onFolder).toHaveBeenCalledWith('/w/site')
        await userEvent.click(screen.getByRole('button', { name: 'Folder: notes' }))
        await userEvent.click(screen.getByRole('menuitem', { name: 'Choose folder…' }))
        expect(onChoose).toHaveBeenCalledTimes(1)
    })

    it('omits Choose folder… when the host cannot choose one', async () => {
        render(<FolderMenu folder="/w/notes" recent={[]} started={false} onFolder={vi.fn()} />)
        await userEvent.click(screen.getByRole('button', { name: 'Folder: notes' }))
        expect(screen.queryByRole('menuitem', { name: 'Choose folder…' })).toBeNull()
    })

    it('in a started chat only names the folder, and says it stays', () => {
        render(
            <FolderMenu
                folder="/w/notes"
                recent={['/w/site']}
                started
                onFolder={vi.fn()}
                onChoose={vi.fn()}
            />
        )
        const label = screen.getByText('notes')
        expect(label.closest('[title]')).toHaveAttribute('title', 'A chat stays in its folder')
        expect(screen.queryByRole('button', { name: /Folder/ })).toBeNull()
    })
})
