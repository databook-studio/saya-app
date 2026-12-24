import type { PermissionRequest } from '@saya/acp-client'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { PendingApproval } from '../state/approvals'
import { isPlanApproval, PlanApprovalCard } from './PlanApprovalCard'

const request = (over: Partial<PermissionRequest> = {}): PermissionRequest => ({
    sessionId: 's1',
    toolCall: {
        toolCallId: 'plan',
        title: 'Approve plan',
        kind: 'switch_mode',
        status: 'pending',
        content: [
            {
                type: 'content',
                content: { type: 'text', text: '1. add the table\n2. **migrate**' },
            },
        ],
    },
    options: [
        { optionId: 'approve_plan', name: 'Approve plan', kind: 'allow_once' },
        { optionId: 'keep_planning', name: 'Keep planning', kind: 'reject_once' },
    ],
    ...over,
})

function open(over: Partial<PermissionRequest> = {}, waiting = 0) {
    const onChoose = vi.fn()
    const onDeny = vi.fn()
    const approval: PendingApproval = { id: 3, request: request(over) }
    render(
        <PlanApprovalCard
            approval={approval}
            waiting={waiting}
            onChoose={onChoose}
            onDeny={onDeny}
            onOpenLink={() => undefined}
        />
    )
    return { onChoose, onDeny }
}

describe('isPlanApproval', () => {
    it('recognises the engine plan request and nothing else', () => {
        expect(isPlanApproval(request())).toBe(true)
        expect(isPlanApproval(request({ options: [] }))).toBe(false)
        const other = request()
        other.toolCall.kind = 'execute'
        expect(isPlanApproval(other)).toBe(false)
    })
})

describe('PlanApprovalCard', () => {
    it('shows the plan as Markdown in a labelled alert dialog', () => {
        open()
        const dialog = screen.getByRole('alertdialog', { name: 'Plan ready' })
        expect(within(dialog).getByText('migrate').tagName).toBe('STRONG')
        expect(within(dialog).getByText(/add the table/)).toBeInTheDocument()
    })

    it('puts the focus on the card, never on a button', () => {
        open()
        expect(screen.getByRole('alertdialog')).toHaveFocus()
    })

    it('approves only with an explicit click on Approve plan', async () => {
        const { onChoose } = open()
        await userEvent.click(screen.getByRole('button', { name: 'Approve plan' }))
        expect(onChoose).toHaveBeenCalledWith(3, 'approve_plan')
    })

    it('keeps planning on its button and denies on Escape', async () => {
        const { onChoose, onDeny } = open()
        await userEvent.click(screen.getByRole('button', { name: 'Keep planning' }))
        expect(onChoose).toHaveBeenCalledWith(3, 'keep_planning')
        await userEvent.keyboard('{Escape}')
        expect(onDeny).toHaveBeenCalledWith(3)
    })

    it('says how many more requests wait', () => {
        open({}, 1)
        expect(screen.getByText('1 more waiting after this one.')).toBeInTheDocument()
    })
})
