import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakePreview } from '../dev/fake-preview'
import type { PaneId } from '../frame'
import { RightPanel } from './RightPanel'

function panel(pane: PaneId | null, withPreview: boolean) {
    const onOpenPane = vi.fn()
    const preview = withPreview ? fakePreview() : undefined
    render(
        <RightPanel
            open
            pane={pane}
            session={undefined}
            host={{ openExternal: () => undefined, preview }}
            onOpenPane={onOpenPane}
            onLauncher={vi.fn()}
            onExpand={vi.fn()}
            onHide={vi.fn()}
            resizer={<i />}
        />
    )
    return { onOpenPane }
}

describe('RightPanel preview', () => {
    it('lists Preview with its shortcut only when the host has one', async () => {
        const { onOpenPane } = panel(null, true)
        const row = screen.getByRole('button', { name: /Preview/ })
        expect(row).toHaveTextContent('⇧⌘P')
        await userEvent.click(row)
        expect(onOpenPane).toHaveBeenCalledWith('preview')
    })

    it('has no Preview row without a preview host', () => {
        panel(null, false)
        expect(screen.queryByRole('button', { name: /Preview/ })).toBeNull()
    })

    it('shows the address bar and keeps to local addresses in the fake pane', async () => {
        panel('preview', true)
        expect(screen.getByRole('heading', { name: 'Preview' })).toBeInTheDocument()
        await userEvent.type(
            screen.getByRole('textbox', { name: 'Address' }),
            'localhost:5173{Enter}'
        )
        await waitFor(() =>
            expect(
                screen.getByText(/The page at http:\/\/localhost:5173\/ appears here/)
            ).toBeInTheDocument()
        )
    })
})
