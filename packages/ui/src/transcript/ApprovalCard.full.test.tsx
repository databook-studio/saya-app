import { readFileSync } from 'node:fs'
import type { PermissionRequest } from '@saya/acp-client'
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApprovalCard } from './ApprovalCard'
import { PlanApprovalCard } from './PlanApprovalCard'

type ToolCall = PermissionRequest['toolCall']

function open(toolCall: ToolCall) {
    render(
        <ApprovalCard
            approval={{ id: 1, request: { sessionId: 's1', toolCall, options: [] } }}
            waiting={0}
            folder="/w"
            onChoose={vi.fn()}
            onDeny={vi.fn()}
        />
    )
    return screen.getByRole('alertdialog')
}

const NOTE =
    'This request holds control or invisible characters. Each is shown as \ufffd below; ' +
    'what runs is unchanged from what was sent.'
const text = (value: string) => ({
    type: 'content' as const,
    content: { type: 'text' as const, text: value },
})

/** True when `first` is drawn ahead of `second`. */
const ahead = (first: Node, second: Node) =>
    Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING)

/** Every scrolled box reports this much content in a box of 100. */
function heights(content: number) {
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(content)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(100)
}

afterEach(() => vi.restoreAllMocks())

// The shapes engine 0.5.11 sends.
describe('what the engine puts ahead of the command or the change', () => {
    it('is drawn ahead of the command it speaks of, as words and not as code', () => {
        const command = 'echo safe \ufffdgnp.exe'
        const dialog = open({
            toolCallId: 't',
            kind: 'execute',
            title: command,
            content: [text(NOTE), text(`in: .\n$ ${command}`)],
            rawInput: { command, cwd: '.' },
        })
        const note = screen.getByText(NOTE)
        expect(note.tagName).toBe('P')
        const blocks = dialog.querySelectorAll('pre')
        expect(blocks).toHaveLength(1)
        expect(blocks[0]!.textContent).toBe(command)
        expect(ahead(note, blocks[0]!)).toBe(true)
    })

    it('is drawn ahead of a change too', () => {
        const dialog = open({
            toolCallId: 't',
            kind: 'edit',
            title: 'Write a\ufffd.txt',
            content: [
                text(NOTE),
                { type: 'diff', path: 'a\ufffd.txt', oldText: null, newText: 'one\n' },
            ],
            rawInput: { path: 'a\ufffd.txt' },
        })
        const note = screen.getByText(NOTE)
        expect(note.tagName).toBe('P')
        expect(ahead(note, dialog.querySelector('.saya-diff')!)).toBe(true)
    })

    it('leaves what is all the engine sent as the block it was', () => {
        open({
            toolCallId: 't',
            kind: 'other',
            title: 'Call a tool',
            content: [text('server: notes\ntool: add')],
        })
        expect(screen.getByText(/tool: add/).tagName).toBe('PRE')
    })
})

describe('a box that does not show everything says so', () => {
    const command = 'echo one\necho two\nrm -rf build'
    const shell: ToolCall = {
        toolCallId: 't',
        kind: 'execute',
        title: 'echo one … (+2 more lines)',
        content: [text(`in: .\n$ ${command}`)],
        rawInput: { command, cwd: '.' },
    }

    it('under a command, with how many lines there are', () => {
        heights(400)
        open(shell)
        expect(
            screen.getByText('Part of this is out of view. Scroll to read all 3 lines.')
        ).toBeInTheDocument()
    })

    it('under arguments and under a change', () => {
        heights(400)
        open({
            toolCallId: 't',
            kind: 'edit',
            title: 'Edit a.txt',
            content: [{ type: 'diff', path: 'a.txt', oldText: 'a\n', newText: 'b\n' }],
            rawInput: { path: 'a.txt', other: true },
        })
        expect(screen.getAllByText(/^Part of this is out of view\./)).toHaveLength(2)
    })

    it('under a plan', () => {
        heights(400)
        const toolCall = { toolCallId: 't', title: 'Plan', content: [text('1. one\n2. two')] }
        render(
            <PlanApprovalCard
                approval={{ id: 1, request: { sessionId: 's1', toolCall, options: [] } }}
                waiting={0}
                onChoose={vi.fn()}
                onDeny={vi.fn()}
                onOpenLink={vi.fn()}
            />
        )
        expect(
            screen.getByText('Part of this is out of view. Scroll to read all of it.')
        ).toBeInTheDocument()
    })

    it('and says nothing when all of it is in view', () => {
        heights(100)
        open(shell)
        expect(screen.queryByText(/out of view/)).not.toBeInTheDocument()
    })

    it('wraps the long lines of a change in the card instead of running them off the side', () => {
        const css = readFileSync('src/theme/tools.css', 'utf8')
        expect(css).toMatch(/\.saya-approval \.saya-diff-row \{\s*min-width: 0;/)
        expect(css).toMatch(/\.saya-approval \.saya-diff-text \{[^}]*white-space: pre-wrap;/)
    })
})
