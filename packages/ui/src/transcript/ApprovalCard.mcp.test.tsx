import type { PermissionRequest } from '@saya/acp-client'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApprovalCard } from './ApprovalCard'

/** The request an MCP server's tool raises, as the engine recorded it (f1_mcp_allowed). */
const mcp: PermissionRequest = {
    sessionId: 's1',
    toolCall: {
        toolCallId: 'call-1',
        kind: 'other',
        status: 'pending',
        title: 'mcp__alpha__echo with {"text":"hello"}',
    },
    options: [
        { optionId: 'allow_once', name: 'Allow once', kind: 'allow_once' },
        { optionId: 'allow_always', name: 'Allow for this session', kind: 'allow_always' },
        { optionId: 'reject_once', name: 'Reject', kind: 'reject_once' },
    ],
}

describe('ApprovalCard for an MCP tool', () => {
    it('shows the call and offers allow once, allow for this session and reject', async () => {
        const onChoose = vi.fn()
        render(
            <ApprovalCard
                approval={{ id: 3, request: mcp }}
                waiting={0}
                folder="/work/app"
                onChoose={onChoose}
                onDeny={vi.fn()}
            />
        )
        expect(
            screen.getByText('SAYA wants to use “echo” of the MCP server alpha.')
        ).toBeInTheDocument()
        // The engine's own line holds the arguments here, so it is shown too.
        expect(screen.getByText('mcp__alpha__echo with {"text":"hello"}')).toBeInTheDocument()
        expect(screen.getByRole('alertdialog')).toHaveFocus()
        expect(onChoose).not.toHaveBeenCalled()
        await userEvent.click(screen.getByRole('button', { name: 'Allow for this session' }))
        expect(onChoose).toHaveBeenCalledWith(3, 'allow_always')
        await userEvent.click(screen.getByRole('button', { name: 'Allow once' }))
        expect(onChoose).toHaveBeenLastCalledWith(3, 'allow_once')
    })

    it('says it once, and no empty arguments, when the request has them on their own', () => {
        const title = 'mcp__calendar__today with {}'
        const content = [{ type: 'content', content: { type: 'text', text: title } }] as never
        const toolCall = { ...mcp.toolCall, title, content, rawInput: {} }
        render(
            <ApprovalCard
                approval={{ id: 3, request: { ...mcp, toolCall } }}
                waiting={0}
                folder="/work/app"
                servers={['calendar']}
                onChoose={vi.fn()}
                onDeny={vi.fn()}
            />
        )
        expect(screen.getByText(/use “today” of the MCP server calendar/)).toBeVisible()
        expect(screen.getByText('mcp__calendar__today')).toBeVisible()
        expect(screen.queryByText(title)).toBeNull()
        expect(screen.queryByText('Arguments')).toBeNull()
        expect(screen.getByText(/The server gets only this request/)).toBeVisible()
    })
})

describe('ApprovalCard for a new file', () => {
    const write = (oldText: string | null, rawInput: object) => {
        const toolCall = {
            ...mcp.toolCall,
            kind: 'edit',
            title: 'Write budget.xlsx',
            content: [{ type: 'diff', path: 'budget.xlsx', oldText, newText: 'a' }],
            rawInput,
        } as never
        render(
            <ApprovalCard
                approval={{ id: 4, request: { ...mcp, toolCall } }}
                waiting={0}
                folder="/work/app"
                onChoose={vi.fn()}
                onDeny={vi.fn()}
            />
        )
        return screen.getByText('Arguments').closest('details')!
    }

    it('says that it is new, and folds arguments that only repeat its name', () => {
        expect(write(null, { path: 'budget.xlsx' })).not.toHaveAttribute('open')
        expect(screen.getByText('Makes a new file')).toBeVisible()
    })

    it('says that a file changes, and shows arguments that say more', () => {
        expect(write('old', { path: 'budget.xlsx', force: true })).toHaveAttribute('open')
        expect(screen.getByText('Changes a file')).toBeVisible()
    })
})
