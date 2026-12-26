import type { PermissionRequest } from '@saya/acp-client'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ApprovalCard } from './ApprovalCard'

type ToolCall = PermissionRequest['toolCall']

function open(toolCall: ToolCall, worker?: PermissionRequest['worker']) {
    render(
        <ApprovalCard
            approval={{
                id: 1,
                request: { sessionId: 's1', toolCall, options: [], ...(worker ? { worker } : {}) },
            }}
            waiting={0}
            folder="/w"
            onChoose={vi.fn()}
            onDeny={vi.fn()}
        />
    )
    return screen.getByRole('alertdialog')
}

const text = (value: string) => ({
    type: 'content' as const,
    content: { type: 'text' as const, text: value },
})
const block = (dialog: HTMLElement) => dialog.querySelectorAll('pre.saya-approval-command')

describe('ApprovalCard: what will happen', () => {
    it('shows a long command whole, in one monospace block, once', () => {
        const command = `for f in ${'a-very-long-file-name '.repeat(200)}; do\n  rm "$f"\ndone`
        const dialog = open({
            toolCallId: 't',
            kind: 'execute',
            title: command,
            content: [text(command)],
            rawInput: { command },
        })
        expect(block(dialog)).toHaveLength(1)
        expect(block(dialog)[0]!.textContent).toBe(command)
        // The title is the command: it is not repeated above the block.
        expect(dialog.textContent!.split('a-very-long-file-name ; do')).toHaveLength(2)
        expect(within(dialog).getByText('SAYA wants to run a command.')).toBeInTheDocument()
    })

    it("shows the engine's text when there is no command", () => {
        const dialog = open({
            toolCallId: 't',
            kind: 'edit',
            title: 'path: out.txt',
            content: [text('@@ -0,0 +1,1 @@\n+hello')],
        })
        expect(within(dialog).getByText('path: out.txt')).toBeInTheDocument()
        expect(block(dialog)[0]!.textContent).toBe('@@ -0,0 +1,1 @@\n+hello')
    })

    it("shows a worker's diff like the lead's", () => {
        const diff = { type: 'diff' as const, path: '/w/a.md', oldText: 'a', newText: 'b' }
        open(
            { toolCallId: 't', kind: 'edit', title: 'a.md', content: [diff] },
            { id: 'c1', label: 'docs' }
        )
        expect(screen.getByRole('figure', { name: 'Changes to /w/a.md' })).toBeInTheDocument()
    })

    it('says plainly when the engine did not say what it will do', () => {
        const dialog = open({ toolCallId: 't', kind: 'execute', title: 'in: .' })
        expect(within(dialog).getByText('SAYA did not say what this will do.')).toBeInTheDocument()
        expect(within(dialog).queryByText('in: .')).toBeNull()
    })
})
