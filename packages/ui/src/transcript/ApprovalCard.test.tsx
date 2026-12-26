import type { PermissionRequest } from '@saya/acp-client'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { PendingApproval } from '../state/approvals'
import { ApprovalCard } from './ApprovalCard'

const request = (over: Partial<PermissionRequest> = {}): PermissionRequest => ({
    sessionId: 's1',
    toolCall: {
        toolCallId: 't1',
        title: 'Run: rm -rf build',
        kind: 'execute',
        rawInput: { command: 'rm -rf build', cwd: '/work/app' },
    },
    options: [
        { optionId: 'allow', name: 'Allow once', kind: 'allow_once' },
        { optionId: 'allow-session', name: 'Allow for this session', kind: 'allow_always' },
        { optionId: 'reject', name: 'Reject', kind: 'reject_once' },
    ],
    ...over,
})

function open(over: Partial<PermissionRequest> = {}, waiting = 0) {
    const onChoose = vi.fn()
    const onDeny = vi.fn()
    const approval: PendingApproval = { id: 7, request: request(over) }
    render(
        <ApprovalCard
            approval={approval}
            waiting={waiting}
            folder="/work/app"
            onChoose={onChoose}
            onDeny={onDeny}
        />
    )
    return { onChoose, onDeny }
}

describe('ApprovalCard', () => {
    it("is an alert dialog that shows the engine's description and the real target", () => {
        open()
        const dialog = screen.getByRole('alertdialog', { name: 'Approval needed' })
        expect(within(dialog).getByText('Run: rm -rf build')).toBeInTheDocument()
        expect(within(dialog).getAllByText('rm -rf build').length).toBeGreaterThan(0)
        expect(within(dialog).getByText('/work/app', { selector: 'dd' })).toBeInTheDocument()
        expect(within(dialog).getByText('/work/app', { selector: 'code' })).toBeInTheDocument()
    })

    it('puts the focus on the card, never on a button', () => {
        open()
        expect(screen.getByRole('alertdialog')).toHaveFocus()
    })

    it('does nothing until the user acts: no allow is sent on open', () => {
        const { onChoose, onDeny } = open()
        expect(onChoose).not.toHaveBeenCalled()
        expect(onDeny).not.toHaveBeenCalled()
    })

    it('Escape denies', async () => {
        const { onChoose, onDeny } = open()
        await userEvent.keyboard('{Escape}')
        expect(onDeny).toHaveBeenCalledWith(7)
        expect(onChoose).not.toHaveBeenCalled()
    })

    it('Enter and Space answer nothing until a button is chosen', async () => {
        const { onChoose, onDeny } = open()
        await userEvent.keyboard('{Enter} ')
        expect(onChoose).not.toHaveBeenCalled()
        expect(onDeny).not.toHaveBeenCalled()
        await userEvent.click(screen.getByRole('button', { name: 'Reject' }))
        expect(onChoose).toHaveBeenCalledWith(7, 'reject')
    })

    it('Reject without an offered reject option is a plain denial', async () => {
        const { onChoose, onDeny } = open({
            options: [{ optionId: 'allow', name: 'Allow once', kind: 'allow_once' }],
        })
        await userEvent.click(screen.getByRole('button', { name: 'Reject' }))
        expect(onDeny).toHaveBeenCalledWith(7)
        expect(onChoose).not.toHaveBeenCalled()
    })

    it('Allow once sends exactly that option', async () => {
        const { onChoose, onDeny } = open()
        await userEvent.click(screen.getByRole('button', { name: 'Allow once' }))
        expect(onChoose).toHaveBeenCalledWith(7, 'allow')
        expect(onDeny).not.toHaveBeenCalled()
    })

    it('offers "Allow for this session" only when the engine offered it', async () => {
        open()
        expect(screen.getByRole('button', { name: 'Allow for this session' })).toBeInTheDocument()
    })

    it('does not invent an allow-for-session option', () => {
        open({
            options: [
                { optionId: 'allow', name: 'Allow once', kind: 'allow_once' },
                { optionId: 'reject', name: 'Reject', kind: 'reject_once' },
            ],
        })
        expect(screen.queryByRole('button', { name: /session/i })).toBeNull()
        expect(screen.getAllByRole('button')).toHaveLength(2)
    })

    it('offers nothing but Reject when the engine offered no allow', () => {
        open({ options: [] })
        expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual(['Reject'])
    })

    it('is inline, not a modal: nothing else on the page is blocked or inert', () => {
        open()
        expect(screen.getByRole('alertdialog')).not.toHaveAttribute('aria-modal', 'true')
        expect(document.querySelector('.saya-overlay')).toBeNull()
    })

    it('stops listening for Escape when it goes away', async () => {
        const onDeny = vi.fn()
        const approval: PendingApproval = { id: 3, request: request() }
        const { unmount } = render(
            <ApprovalCard
                approval={approval}
                waiting={0}
                folder="/w"
                onChoose={vi.fn()}
                onDeny={onDeny}
            />
        )
        unmount()
        await userEvent.keyboard('{Escape}')
        expect(onDeny).not.toHaveBeenCalled()
    })

    it("shows an edit's diff and says how many requests wait", () => {
        open(
            {
                toolCall: {
                    toolCallId: 't',
                    title: 'Edit a.md',
                    kind: 'edit',
                    content: [{ type: 'diff', path: '/w/a.md', oldText: 'a', newText: 'b' }],
                },
            },
            2
        )
        expect(screen.getByRole('figure', { name: 'Changes to /w/a.md' })).toBeInTheDocument()
        expect(screen.getByText('2 more waiting after this one.')).toBeInTheDocument()
    })

    it('copes with a request that has no title or arguments', () => {
        open({ toolCall: { toolCallId: 't' } })
        expect(screen.getByText('SAYA did not say what this will do.')).toBeInTheDocument()
    })

    it('says which worker is asking, in words a screen reader reads', () => {
        open({ worker: { id: 'c1', label: 'backend' } })
        const dialog = screen.getByRole('alertdialog')
        expect(within(dialog).getByText('From backend')).toBeInTheDocument()
        expect(dialog).toHaveAccessibleDescription(/From backend/)
    })

    it('names an unnamed worker by what it is, and says nothing for the lead', () => {
        open({ worker: { id: 'c1', label: '' } })
        expect(screen.getByText('From a worker')).toBeInTheDocument()
    })

    it('has no "From" line when the lead asks', () => {
        open()
        expect(screen.queryByText(/^From /)).toBeNull()
    })
})
