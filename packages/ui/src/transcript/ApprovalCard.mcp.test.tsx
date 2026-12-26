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

describe('ApprovalCard for an MCP tool whose server the engine names', () => {
    const title = 'mcp__my__cal__today with {}'
    const open = (target: NonNullable<PermissionRequest['mcp']>, more = '', headline = title) => {
        const text = `${title}\nMCP server: my__cal, at c.example.com${more}`
        const content = [{ type: 'content', content: { type: 'text', text } }] as never
        const toolCall = { ...mcp.toolCall, title: headline, content, rawInput: {} }
        render(
            <ApprovalCard
                approval={{ id: 3, request: { ...mcp, toolCall, mcp: target } }}
                waiting={0}
                folder="/work/app"
                onChoose={vi.fn()}
                onDeny={vi.fn()}
            />
        )
        return screen.getByRole('alertdialog')
    }
    const web = { server: 'my__cal', host: 'c.example.com', tool: 'today', title: 'Meetings' }
    const fact = (name: string) => screen.getByText(name).nextElementSibling

    it('shows the server, its host and the tool’s own title, each once', () => {
        const card = open(web, '\nthe server calls this tool: Meetings')
        expect(card).toHaveTextContent('SAYA wants to use “today” of the MCP server my__cal.')
        expect(fact('MCP server')).toHaveTextContent(/^my__cal$/)
        expect(fact('Goes to')).toHaveTextContent(/^c\.example\.com$/)
        expect(fact('The server calls it')).toHaveTextContent(/^“Meetings”$/)
        expect(card).toHaveTextContent('c.example.com gets only this request.')
        expect(card.querySelector('pre')).toBeNull()
    })

    it('says that a program stays on this computer', () => {
        const card = open({ server: 'my__cal', tool: 'today' })
        expect(fact('Goes to')).toHaveTextContent('A program on this computer')
        expect(screen.queryByText('The server calls it')).toBeNull()
        expect(card).toHaveTextContent('The program gets only this request.')
    })

    it('writes out hidden characters of the server’s words', () => {
        open({ ...web, title: 'Safe \u202etool' })
        expect(fact('The server calls it')).toHaveTextContent('“Safe ⟨U+202E⟩tool”')
    })

    it('keeps text that says more than the facts, or that the title does not repeat', () => {
        expect(open(web, '\nand it deletes the calendar').querySelector('pre')).toHaveTextContent(
            'and it deletes the calendar'
        )
    })

    it('keeps the whole text when the title was cut', () => {
        expect(open(web, '', 'mcp__my__cal__today … (cut)').querySelector('pre')).toHaveTextContent(
            title
        )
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
