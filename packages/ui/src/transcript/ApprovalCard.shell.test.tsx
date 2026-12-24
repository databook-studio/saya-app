import type { PermissionRequest } from '@saya/acp-client'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ApprovalCard } from './ApprovalCard'

type ToolCall = PermissionRequest['toolCall']

const text = (value: string) => ({
    type: 'content' as const,
    content: { type: 'text' as const, text: value },
})

/** A shell request the way the engine sends it. */
function shell(
    command: string,
    over: { cwd?: string; input?: object; content?: string[]; title?: string } = {}
): ToolCall {
    const { cwd = '.', input = {}, content, title = command } = over
    return {
        toolCallId: 't',
        kind: 'execute',
        title,
        content: (content ?? [`in: ${cwd}\n$ ${command}`]).map(text),
        rawInput: { command, cwd, ...input },
    }
}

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

const blocks = (dialog: HTMLElement) =>
    Array.from(dialog.querySelectorAll('pre.saya-approval-command'), b => b.textContent)
const count = (dialog: HTMLElement, part: string) => dialog.textContent!.split(part).length - 1
const args = (dialog: HTMLElement) => dialog.querySelector('details.saya-tool-args')

describe('ApprovalCard: a shell request', () => {
    it('shows the command once, the description as a line, and no arguments', () => {
        const dialog = open(shell('cargo test', { input: { description: 'Run the tests' } }))
        expect(blocks(dialog)).toEqual(['cargo test'])
        expect(count(dialog, 'cargo test')).toBe(1)
        expect(screen.getByText('Run the tests').tagName).toBe('P')
        expect(screen.getByText('Saya wants to run a command.')).toBeInTheDocument()
        expect(args(dialog)).toBeNull()
        expect(dialog.textContent).not.toContain('in: .')
    })

    it('shows a multi-line command once, whatever the headline says', () => {
        const command = 'echo one\necho two'
        const dialog = open(shell(command, { title: 'echo one … (+1 more line)' }))
        expect(blocks(dialog)).toEqual([command])
        expect(count(dialog, 'echo one')).toBe(1)
    })

    it('does not repeat a command cut in the title', () => {
        const command = `echo ${'x'.repeat(400)}`
        const title = `${command.slice(0, 170)}… (cut, full command below)`
        const dialog = open(shell(command, { title }))
        expect(count(dialog, 'echo x')).toBe(1)
    })

    it('keeps a title that says something else', () => {
        open(shell('rm -rf build', { title: 'Clean the build' }))
        expect(screen.getByText('Clean the build')).toBeInTheDocument()
    })

    it('keeps another folder visible', () => {
        const dialog = open(shell('ls', { cwd: 'crates/core' }))
        expect(screen.getByText('crates/core')).toBeInTheDocument()
        expect(blocks(dialog)).toEqual(['ls'])
    })

    it.each([
        ['extra words after the command', 'in: .\n$ ls\nThis writes outside the folder.'],
        ['another folder than the input says', 'in: /etc\n$ ls'],
        ['extra words before the command', 'Careful.\nin: .\n$ ls'],
    ])('shows content with %s', (_, content) => {
        const dialog = open(shell('ls', { content: [content] }))
        expect(blocks(dialog)).toContain(content)
    })

    it('shows extra words in their own block beside the command', () => {
        const dialog = open(shell('ls', { content: ['in: .\n$ ls', 'Needs the network.'] }))
        expect(blocks(dialog)).toEqual(['ls', 'Needs the network.'])
    })

    it('shows the whole content and the input when the input was cut', () => {
        const full = `echo ${'y'.repeat(1500)}`
        const dialog = open({
            toolCallId: 't',
            kind: 'execute',
            title: 'echo … (cut, full command below)',
            content: [text(`in: .\n$ ${full}`)],
            rawInput: { command: 'echo yyy … [cut]', cwd: '.', truncated: true },
        })
        expect(blocks(dialog)).toEqual([`in: .\n$ ${full}`])
        expect(args(dialog)!.textContent).toContain('"truncated": true')
    })

    it('shows the content when its command differs from the input', () => {
        const dialog = open(shell('ls', { content: ['in: .\n$ ls && rm -rf /'] }))
        expect(blocks(dialog)).toEqual(['in: .\n$ ls && rm -rf /'])
        expect(args(dialog)!.textContent).toContain('"command": "ls"')
    })

    it('shows other arguments, without repeating the command there', () => {
        const dialog = open(shell('sleep 9', { input: { run_in_background: true } }))
        expect(args(dialog)!.textContent).toContain('"run_in_background": true')
        expect(count(dialog, 'sleep 9')).toBe(1)
    })

    it('never cuts long arguments', () => {
        const tail = 'the-very-end'
        const dialog = open({
            toolCallId: 't',
            kind: 'other',
            title: 'send',
            rawInput: { body: 'z'.repeat(20_000) + tail },
        })
        expect(args(dialog)!.textContent).toContain(tail)
    })
})
