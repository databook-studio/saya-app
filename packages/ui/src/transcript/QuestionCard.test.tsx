import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { PendingQuestion } from '../state/questions'
import { QuestionCard } from './QuestionCard'

const question = (over: Partial<PendingQuestion['request']> = {}): PendingQuestion => ({
    id: 4,
    request: {
        sessionId: 's1',
        question: 'Which color?',
        options: [
            { label: 'Blue', description: 'calm' },
            { label: 'Red', description: '' },
        ],
        allowFreeText: true,
        ...over,
    },
})

function open(q = question(), waiting = 0) {
    const onAnswer = vi.fn()
    const onSkip = vi.fn()
    render(<QuestionCard question={q} waiting={waiting} onAnswer={onAnswer} onSkip={onSkip} />)
    return { onAnswer, onSkip }
}

describe('QuestionCard', () => {
    it('shows the question as plain text, with each option and its description', () => {
        open(question({ question: 'Pick <b>one</b>?' }))
        const card = screen.getByRole('group', { name: 'Question from the agent' })
        expect(within(card).getByText('Pick <b>one</b>?')).toBeInTheDocument()
        expect(within(card).getByRole('button', { name: /Blue/ })).toHaveTextContent('calm')
        expect(within(card).getByRole('button', { name: 'Red' })).toBeInTheDocument()
    })

    it('answers with the option label when it is clicked', async () => {
        const { onAnswer } = open()
        await userEvent.click(screen.getByRole('button', { name: /Blue/ }))
        expect(onAnswer).toHaveBeenCalledWith(4, 'Blue')
    })

    it("sends the person's own words, bounded, and clears nothing on an empty box", async () => {
        const { onAnswer } = open()
        const box = screen.getByRole('textbox', { name: 'Your own answer' })
        expect(box).toHaveAttribute('maxlength', '4000')
        const send = screen.getByRole('button', { name: 'Send answer' })
        expect(send).toBeDisabled()
        await userEvent.type(box, 'teal{Enter}')
        expect(onAnswer).toHaveBeenCalledWith(4, 'teal')
    })

    it('has no text box when the engine does not allow free text', () => {
        open(question({ allowFreeText: false }))
        expect(screen.queryByRole('textbox')).toBeNull()
    })

    it('skips with the button and with Escape', async () => {
        const { onSkip } = open()
        await userEvent.click(screen.getByRole('button', { name: 'Skip' }))
        expect(onSkip).toHaveBeenCalledWith(4)
        await userEvent.keyboard('{Escape}')
        expect(onSkip).toHaveBeenCalledTimes(2)
    })

    it('says how many more questions wait', () => {
        open(question(), 2)
        expect(screen.getByText('2 more waiting after this one.')).toBeInTheDocument()
    })
})
