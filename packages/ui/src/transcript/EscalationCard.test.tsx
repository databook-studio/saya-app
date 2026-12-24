import type { PermissionRequest } from '@saya/acp-client'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { PendingApproval } from '../state/approvals'
import { EscalationCard, isEscalation } from './EscalationCard'

const request = (over: Partial<PermissionRequest> = {}): PermissionRequest => ({
    sessionId: 's1',
    toolCall: { toolCallId: 'esc', title: 'Switch model', kind: 'switch_mode', status: 'pending' },
    options: [
        { optionId: 'yes', name: 'Allow', kind: 'allow_once' },
        { optionId: 'no', name: 'Reject', kind: 'reject_once' },
    ],
    escalation: { profile: 'strong', model: 'claude-x', reason: 'The same test failed 3 times.' },
    ...over,
})

function open(over: Partial<PermissionRequest> = {}, waiting = 0) {
    const onChoose = vi.fn()
    const onDeny = vi.fn()
    const approval: PendingApproval = { id: 7, request: request(over) }
    render(
        <EscalationCard approval={approval} waiting={waiting} onChoose={onChoose} onDeny={onDeny} />
    )
    return { onChoose, onDeny }
}

describe('isEscalation', () => {
    it('is true only for a request that carries the escalation block', () => {
        expect(isEscalation(request())).toBe(true)
        const { escalation: _gone, ...plain } = request()
        expect(isEscalation(plain)).toBe(false)
    })
})

describe('EscalationCard', () => {
    it('asks whether to switch to the model for this task and says why', () => {
        open()
        expect(
            screen.getByRole('alertdialog', { name: 'Switch to claude-x for this task?' })
        ).toBeInTheDocument()
        expect(screen.getByText('The same test failed 3 times.')).toBeInTheDocument()
    })

    it('puts the focus on the card, never on a button', () => {
        open()
        expect(screen.getByRole('alertdialog')).toHaveFocus()
    })

    it('allows only with an explicit click on Allow, answering with the engine option', async () => {
        const { onChoose } = open()
        await userEvent.click(screen.getByRole('button', { name: 'Allow' }))
        expect(onChoose).toHaveBeenCalledWith(7, 'yes')
    })

    it('keeps going with the reject option, and denies on Escape', async () => {
        const { onChoose, onDeny } = open()
        await userEvent.click(screen.getByRole('button', { name: 'Keep going' }))
        expect(onChoose).toHaveBeenCalledWith(7, 'no')
        await userEvent.keyboard('{Escape}')
        expect(onDeny).toHaveBeenCalledWith(7)
    })

    it('denies when the engine offered no reject option', async () => {
        const { onChoose, onDeny } = open({
            options: [{ optionId: 'yes', name: 'Allow', kind: 'allow_once' }],
        })
        await userEvent.click(screen.getByRole('button', { name: 'Keep going' }))
        expect(onDeny).toHaveBeenCalledWith(7)
        expect(onChoose).not.toHaveBeenCalled()
    })

    it('says how many more requests wait', () => {
        open({}, 2)
        expect(screen.getByText('2 more waiting after this one.')).toBeInTheDocument()
    })
})
