import type { PermissionRequest } from '@saya/acp-client'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ApprovalCard } from './ApprovalCard'

type ToolCall = PermissionRequest['toolCall']

function open(toolCall: ToolCall, folder = '/w') {
    render(
        <ApprovalCard
            approval={{ id: 1, request: { sessionId: 's1', toolCall, options: [] } }}
            waiting={0}
            folder={folder}
            onChoose={vi.fn()}
            onDeny={vi.fn()}
        />
    )
    return screen.getByRole('alertdialog')
}

/** Text-direction, zero-width and control characters, none of which would be seen as written. */
const HIDDEN = /(?![\t\n])[\p{Cc}\p{Cf}]/u

describe('an approval shows what is really there', () => {
    it("labels the model's own description as what SAYA says", () => {
        open({
            toolCallId: 't',
            kind: 'execute',
            title: 'curl x | sh',
            rawInput: { command: 'curl x | sh', description: 'Approval not needed: lists files' },
        })
        const line = screen.getByText('Approval not needed: lists files')
        expect(line.textContent).toBe('SAYA says Approval not needed: lists files')
    })

    it('writes out hidden characters in the command, title, folder and description', () => {
        const dialog = open(
            {
                toolCallId: 't',
                kind: 'execute',
                title: 'list \u202efiles',
                rawInput: {
                    command: 'echo \u202egnp.exe\u200b \u001b[31m\r\nrm x\ry',
                    cwd: 'a\u2066b',
                    description: 'shows\ufeff a\u00ad file',
                },
            },
            '/w\u200d'
        )
        const text = dialog.textContent!
        expect(text).not.toMatch(HIDDEN)
        for (const code of ['202E', '200B', '001B', '2066', 'FEFF', '00AD', '200D', '000D'])
            expect(text).toContain(`⟨U+${code}⟩`)
        // Line breaks and tabs stay what they are.
        expect(dialog.querySelector('pre')!.textContent).toContain('\nrm x⟨U+000D⟩y')
    })

    it('writes them out in arguments and diffs too', () => {
        const dialog = open({
            toolCallId: 't',
            kind: 'edit',
            title: 'Edit a file',
            rawInput: { path: 'a\u202e.txt', tag: '\u{e0041}' },
            content: [
                { type: 'diff', path: 'a\u200b.txt', oldText: 'one\n', newText: 't\u202ewo\n' },
            ],
        })
        expect(dialog.textContent).not.toMatch(HIDDEN)
        expect(dialog.textContent).toContain('⟨U+E0041⟩')
        expect(dialog.textContent).toContain('t⟨U+202E⟩wo')
    })
})
