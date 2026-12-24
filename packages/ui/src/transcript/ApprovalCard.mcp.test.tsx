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
        expect(screen.getByText(/mcp__alpha__echo/)).toBeInTheDocument()
        expect(screen.getByRole('alertdialog')).toHaveFocus()
        expect(onChoose).not.toHaveBeenCalled()
        await userEvent.click(screen.getByRole('button', { name: 'Allow for this session' }))
        expect(onChoose).toHaveBeenCalledWith(3, 'allow_always')
        await userEvent.click(screen.getByRole('button', { name: 'Allow once' }))
        expect(onChoose).toHaveBeenLastCalledWith(3, 'allow_once')
    })
})
