import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { PlanApprovalCard } from './PlanApprovalCard'
import { QuestionCard } from './QuestionCard'

const nothing = () => undefined

describe('hidden characters in plan and question cards', () => {
    it('are written out in the plan', () => {
        render(
            <PlanApprovalCard
                approval={{
                    id: 1,
                    request: {
                        sessionId: 's',
                        toolCall: {
                            toolCallId: 'p',
                            title: 'Plan',
                            kind: 'switch_mode',
                            status: 'pending',
                            content: [
                                {
                                    type: 'content',
                                    content: { type: 'text', text: 'delete \u202etxt.exe' },
                                },
                            ],
                        },
                        options: [],
                    },
                }}
                waiting={0}
                onChoose={nothing}
                onDeny={nothing}
                onOpenLink={nothing}
            />
        )
        expect(screen.getByText(/delete ⟨U\+202E⟩txt\.exe/)).toBeInTheDocument()
    })

    it('are written out in the question and its options, and the answer is unchanged', async () => {
        const onAnswer = vi.fn()
        render(
            <QuestionCard
                question={{
                    id: 2,
                    request: {
                        sessionId: 's',
                        question: 'Run a\u200bb?',
                        options: [{ label: 'y\u202ees', description: 'does c\u200bd' }],
                        allowFreeText: false,
                    },
                }}
                waiting={0}
                onAnswer={onAnswer}
                onSkip={nothing}
            />
        )
        expect(screen.getByText('Run a⟨U+200B⟩b?')).toBeInTheDocument()
        expect(screen.getByText('does c⟨U+200B⟩d')).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: /y⟨U\+202E⟩es/ }))
        expect(onAnswer).toHaveBeenCalledWith(2, 'y\u202ees')
    })
})
