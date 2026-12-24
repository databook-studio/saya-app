import type { PermissionRequest } from '@saya/acp-client'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { PendingApproval } from '../state/approvals'
import { ApprovalCard } from './ApprovalCard'
import { EscalationCard } from './EscalationCard'
import { PlanApprovalCard } from './PlanApprovalCard'
import { QuestionCard } from './QuestionCard'

const options = [
    { optionId: 'approve_plan', name: 'Allow once', kind: 'allow_once' as const },
    { optionId: 'keep_planning', name: 'Reject', kind: 'reject_once' as const },
]
const request: PermissionRequest = {
    sessionId: 's1',
    toolCall: { toolCallId: 't1', title: 'ls', kind: 'execute', rawInput: { command: 'ls' } },
    options,
}
const approval: PendingApproval = { id: 1, request }
const no = vi.fn()

const cards = {
    ApprovalCard: (end: () => void) => (
        <ApprovalCard approval={approval} waiting={0} folder="/w" onChoose={end} onDeny={end} />
    ),
    PlanApprovalCard: (end: () => void) => (
        <PlanApprovalCard
            approval={approval}
            waiting={0}
            onChoose={end}
            onDeny={end}
            onOpenLink={no}
        />
    ),
    EscalationCard: (end: () => void) => (
        <EscalationCard approval={approval} waiting={0} onChoose={end} onDeny={end} />
    ),
    QuestionCard: (end: () => void) => (
        <QuestionCard
            question={{
                id: 1,
                request: { sessionId: 's1', question: 'Which?', options: [], allowFreeText: true },
            }}
            waiting={0}
            onAnswer={end}
            onSkip={end}
        />
    ),
}

const card = (container: HTMLElement) => container.querySelector<HTMLElement>('.saya-approval')!
const escape = (target: Element) => fireEvent.keyDown(target, { key: 'Escape' })

describe.each(Object.entries(cards))('%s: keys and focus', (_name, element) => {
    it('ignores Escape pressed outside the card', () => {
        const end = vi.fn()
        render(
            <>
                <input aria-label="Search" />
                {element(end)}
            </>
        )
        const search = screen.getByRole('textbox', { name: 'Search' })
        search.focus()
        escape(search)
        escape(document.body)
        expect(end).not.toHaveBeenCalled()
    })

    it('answers Escape from inside the card', () => {
        const end = vi.fn()
        const { container } = render(element(end))
        escape(card(container).querySelector('button')!)
        expect(end).toHaveBeenCalledTimes(1)
    })

    it('takes focus itself, not a button, when focus was nowhere', () => {
        const { container } = render(element(vi.fn()))
        expect(card(container)).toHaveFocus()
    })

    it('never takes focus from someone typing, and announces itself', () => {
        const typing = <textarea aria-label="Message" />
        const view = render(<>{typing}</>)
        const box = screen.getByRole('textbox', { name: 'Message' })
        box.focus()
        view.rerender(
            <>
                {typing}
                {element(vi.fn())}
            </>
        )
        expect(box).toHaveFocus()
        expect(view.container.querySelector('[aria-live="assertive"]')).toHaveTextContent(
            /waiting for you/i
        )
    })

    it('never takes focus from an open dialog', () => {
        const dialog = document.createElement('div')
        dialog.setAttribute('role', 'dialog')
        document.body.append(dialog)
        const { container } = render(element(vi.fn()))
        expect(card(container)).not.toHaveFocus()
        dialog.remove()
    })
})
