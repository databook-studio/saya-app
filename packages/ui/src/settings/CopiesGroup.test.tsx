import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CopiesGroup, type CopiesApi } from './CopiesGroup'

const clean = { path: '/copies/a', branch: 'saya/fix-a-1a2b', repo: '/work/notes', stays: '' }
const held = {
    path: '/copies/b',
    branch: 'saya/fix-b-3c4d',
    repo: '/work/notes',
    stays: 'It holds 1 file with uncommitted changes.',
}

describe('copies without a chat', () => {
    it('shows each, and offers to remove only one that holds nothing', async () => {
        let left = [clean, held]
        const api: CopiesApi = {
            list: vi.fn(async () => left),
            reveal: vi.fn(),
            remove: vi.fn(async () => {
                left = [held]
            }),
        }
        render(<CopiesGroup api={api} />)
        const rows = await screen.findAllByRole('listitem')
        const [first, second] = rows.map(row => within(row))
        expect(second!.getByText(/1 file with uncommitted changes/)).toBeVisible()
        expect(second!.queryByRole('button', { name: /^Remove/ })).toBeNull()
        await userEvent.click(second!.getByRole('button', { name: /^Show in folder/ }))
        expect(api.reveal).toHaveBeenCalledWith('/copies/b')
        await userEvent.click(first!.getByRole('button', { name: /^Remove/ }))
        expect(api.remove).toHaveBeenCalledWith('/copies/a')
        expect(await screen.findAllByRole('listitem')).toHaveLength(1)
    })

    it('is not there when there are none', async () => {
        const api = { list: vi.fn(async () => []), reveal: vi.fn(), remove: vi.fn() }
        const { container } = render(<CopiesGroup api={api} />)
        await vi.waitFor(() => expect(api.list).toHaveBeenCalled())
        expect(container).toBeEmptyDOMElement()
    })
})
