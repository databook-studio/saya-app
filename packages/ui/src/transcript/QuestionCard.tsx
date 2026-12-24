import { MAX_ANSWER_CHARS } from '@saya/acp-client'
import { useId, useState, type FormEvent } from 'react'
import type { PendingQuestion } from '../state/questions'
import { visible } from '../utils/visible'
import { useCard } from './useCard'

type Props = {
    question: PendingQuestion
    /** How many more questions wait behind this one. */
    waiting: number
    onAnswer: (id: number, text: string) => void
    onSkip: (id: number) => void
}

/**
 * The agent's question as a card at the end of the conversation: its options as buttons, an
 * optional box for the person's own words, and Skip. Skipping (or Escape inside the card) tells the agent the
 * question was cancelled; nothing here picks an answer for the person.
 */
export function QuestionCard({ question, waiting, onAnswer, onSkip }: Props) {
    const { id, request } = question
    const titleId = useId()
    const [text, setText] = useState('')

    const { ref, said } = useCard(id, 'Question from the agent', () => onSkip(id))

    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (text.trim() !== '') onAnswer(id, text)
    }

    return (
        <section
            ref={ref}
            tabIndex={-1}
            role="group"
            aria-labelledby={titleId}
            className="saya-approval saya-question"
        >
            <span className="saya-sr-only" aria-live="assertive">
                {said}
            </span>
            <h2 id={titleId} className="saya-approval-title">
                Question from the agent
            </h2>
            <p className="saya-approval-desc">{visible(request.question)}</p>
            {request.options.length > 0 && (
                <div className="saya-question-options">
                    {request.options.map(option => (
                        <button
                            key={option.label}
                            type="button"
                            className="saya-btn saya-question-option"
                            onClick={() => onAnswer(id, option.label)}
                        >
                            <span>{visible(option.label)}</span>
                            {option.description && (
                                <span className="saya-question-hint">
                                    {visible(option.description)}
                                </span>
                            )}
                        </button>
                    ))}
                </div>
            )}
            {request.allowFreeText && (
                <form className="saya-question-free" onSubmit={submit}>
                    <input
                        type="text"
                        className="saya-question-input"
                        aria-label="Your own answer"
                        placeholder="Or answer in your own words"
                        maxLength={MAX_ANSWER_CHARS}
                        value={text}
                        onChange={event => setText(event.target.value)}
                    />
                    <button
                        type="submit"
                        className="saya-btn"
                        data-variant="primary"
                        disabled={text.trim() === ''}
                    >
                        Send answer
                    </button>
                </form>
            )}
            {waiting > 0 && (
                <p className="saya-empty">{`${waiting} more waiting after this one.`}</p>
            )}
            <div className="saya-approval-actions">
                <button type="button" className="saya-btn" onClick={() => onSkip(id)}>
                    Skip
                </button>
            </div>
        </section>
    )
}
