import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TurnChanges } from './TurnChanges'

describe('TurnChanges', () => {
    const files = [
        { path: '/w/src/a.md', added: 3, removed: 1 },
        { path: '/other/b.md', added: 0, removed: 2 },
    ]

    it('lists each file with its counts, relative to the folder when it is inside it', () => {
        render(<TurnChanges files={files} folder="/w" onOpen={vi.fn()} />)
        const card = screen.getByRole('region', { name: 'Changes this turn' })
        expect(within(card).getByRole('button', { name: /src\/a\.md/ })).toHaveTextContent('+3')
        expect(within(card).getByRole('button', { name: /src\/a\.md/ })).toHaveTextContent('−1')
        expect(within(card).getByRole('button', { name: /\/other\/b\.md/ })).toBeInTheDocument()
        expect(card).toHaveTextContent('2 files changed')
    })

    it('opens the clicked file in the Changes pane', async () => {
        const onOpen = vi.fn()
        render(<TurnChanges files={files} folder="/w" onOpen={onOpen} />)
        await userEvent.click(screen.getByRole('button', { name: /src\/a\.md/ }))
        expect(onOpen).toHaveBeenCalledWith('/w/src/a.md')
    })

    it('says one file in the singular and renders nothing for none', () => {
        const { rerender, container } = render(
            <TurnChanges files={files.slice(0, 1)} folder="/w" onOpen={vi.fn()} />
        )
        expect(screen.getByRole('region')).toHaveTextContent('1 file changed')
        rerender(<TurnChanges files={[]} folder="/w" onOpen={vi.fn()} />)
        expect(container).toBeEmptyDOMElement()
    })

    it('is plain text where there is no pane to open', () => {
        render(<TurnChanges files={files} folder="/w" />)
        expect(screen.queryByRole('button')).toBeNull()
        expect(screen.getByText('src/a.md')).toBeInTheDocument()
    })
})
