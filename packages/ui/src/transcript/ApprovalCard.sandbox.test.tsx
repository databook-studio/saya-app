import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ToolCallFields } from '@saya/acp-client'
import { describe, expect, it, vi } from 'vitest'
import { ApprovalCard } from './ApprovalCard'

const command = 'mktemp made.XXXXXX'
const text = `in: .\n$ ${command}\nruns in the sandbox: can change files in this project, no network`

const card = (toolCall: Partial<ToolCallFields>, onChoose = vi.fn()) => {
    render(
        <ApprovalCard
            approval={{
                id: 1,
                request: {
                    sessionId: 's1',
                    toolCall: { toolCallId: 'c1', title: command, kind: 'execute', ...toolCall },
                    options: [
                        { optionId: 'allow_once', name: 'Allow once', kind: 'allow_once' },
                        {
                            optionId: 'allow_always',
                            name: 'Allow for this session',
                            kind: 'allow_always',
                        },
                        { optionId: 'reject', name: 'Reject', kind: 'reject_once' },
                    ],
                },
            }}
            waiting={0}
            folder="/w"
            onChoose={onChoose}
            onDeny={vi.fn()}
        />
    )
    return onChoose
}

const said = (sandbox: unknown) => ({
    rawInput: { command, cwd: '.', sandbox },
    content: [{ type: 'content' as const, content: { type: 'text' as const, text } }],
})

describe('a sandboxed command', () => {
    it('says what it can do and offers the answer for this chat', async () => {
        const onChoose = card(said(true))
        expect(
            screen.getByText(
                'Runs in a sandbox: it can change files in this project and has no network.'
            )
        ).toBeInTheDocument()
        expect(screen.getByText(/only to sandboxed commands/)).toBeInTheDocument()
        expect(screen.queryByText('Arguments')).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'Allow for this chat' }))
        expect(onChoose).toHaveBeenCalledWith(1, 'allow_always')
    })

    it.each([
        ['text alone', { rawInput: { command }, content: said(true).content }],
        ['a string flag', said('true')],
        ['another kind', { ...said(true), kind: 'other' as const }],
    ])('is not claimed from %s', (_name, toolCall) => {
        card(toolCall)
        expect(screen.queryByText(/^Runs in a sandbox/)).toBeNull()
        expect(screen.getByRole('button', { name: 'Allow for this session' })).toBeInTheDocument()
    })
})
