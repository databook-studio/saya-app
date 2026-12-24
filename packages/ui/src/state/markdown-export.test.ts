import { describe, expect, it } from 'vitest'
import { chatMarkdown, exportFileName } from './markdown-export'
import { sessionReducer, type SessionAction } from './reducer'
import { emptySession } from './session-view'

const build = (...actions: SessionAction[]) =>
    actions.reduce(sessionReducer, emptySession('s1', '/work/private-folder'))
const update = (u: Record<string, unknown>): SessionAction => ({
    type: 'update',
    update: u as never,
})
const say = (t: string) =>
    update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: t } })
const think = (t: string) =>
    update({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: t } })
const tool = (id: string, title: string, status: string) =>
    update({ sessionUpdate: 'tool_call', toolCallId: id, title, kind: 'read', status })

describe('chatMarkdown', () => {
    it('writes the title, then your messages and Saya’s replies in order', () => {
        const md = chatMarkdown(
            'Launch plan',
            build({ type: 'prompt_sent', text: 'Plan it' }, say('Here is the plan.') as never)
        )
        expect(md.startsWith('# Launch plan\n')).toBe(true)
        expect(md).toMatch(/## You\n\nPlan it\n\n## Saya\n\nHere is the plan\.\n$/)
    })

    it('summarises each tool call on one line and leaves out thoughts and the folder path', () => {
        const md = chatMarkdown(
            'T',
            build(
                { type: 'prompt_sent', text: 'go' },
                think('private musing'),
                tool('t1', 'Read notes.md\nsecond line', 'completed'),
                tool('t2', 'Run tests', 'failed'),
                say('Done.')
            )
        )
        expect(md).toContain('- Tool: Read notes.md second line (completed)\n')
        expect(md).toContain('- Tool: Run tests (failed)\n')
        expect(md.match(/## Saya/g)).toHaveLength(1)
        expect(md).not.toContain('private musing')
        expect(md).not.toContain('/work/private-folder')
    })

    it('says so for a chat with no messages', () => {
        expect(chatMarkdown('Empty', emptySession('x'))).toContain('_No messages._')
    })
})

describe('exportFileName', () => {
    it('makes a plain, bounded file name from the title', () => {
        expect(exportFileName('Plan: the / launch?')).toBe('Plan the launch.md')
        expect(exportFileName('   ')).toBe('Chat.md')
        expect(exportFileName('x'.repeat(200)).length).toBeLessThanOrEqual(83)
    })
})
