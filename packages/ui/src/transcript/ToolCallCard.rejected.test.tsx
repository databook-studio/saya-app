import type { SessionUpdate } from '@saya/acp-client'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { chatMarkdown } from '../state/markdown-export'
import { sessionReducer } from '../state/reducer'
import { emptySession } from '../state/session-view'
import { ToolCallCard } from './ToolCallCard'
import { ToolGroup } from './ToolGroup'

const REPLAYED = { linesAdded: 0, linesRemoved: 0, stepsDropped: 0 }

/** The view after what an engine says of a call the person refused. */
function refused(said: object, first: object = {}) {
    const start = {
        sessionUpdate: 'tool_call',
        toolCallId: 'call-1',
        title: 'Run rm notes.txt',
        kind: 'execute',
        status: 'pending',
        ...first,
    }
    const end = {
        sessionUpdate: 'tool_call_update',
        toolCallId: 'call-1',
        status: 'failed',
        content: [{ type: 'content', content: { type: 'text', text: 'exit code 1' } }],
        ...said,
    }
    return [start, end].reduce(
        (view, update) => sessionReducer(view, { type: 'update', update: update as SessionUpdate }),
        emptySession('s1')
    )
}
const callOf = (view: ReturnType<typeof refused>) => view.tools['call-1']!

describe('a call the person said no to', () => {
    it('says so, and is no failure', () => {
        const view = refused({ rejected: true })
        render(<ToolCallCard tool={callOf(view)} settled />)
        expect(screen.getByRole('button')).toHaveAccessibleName('Run rm notes.txt You said no')
        expect(screen.getByText('You said no')).toBeVisible()
        expect(screen.getByRole('article')).toHaveAttribute('data-status', 'rejected')
        expect(chatMarkdown('T', view)).toContain('- Tool: Run rm notes.txt (you said no)')
    })

    it('says the same in a chat that is opened again', () => {
        const view = refused({ replayed: REPLAYED, rejected: true })
        render(<ToolCallCard tool={callOf(view)} settled />)
        expect(screen.getByRole('article')).toHaveTextContent('Run rm notes.txtYou said no')
        expect(screen.queryByText('Failed')).toBeNull()
    })

    it('is not counted among the failed ones of a group', () => {
        const no = callOf(refused({ rejected: true }, { kind: 'read' }))
        const broken = { ...callOf(refused({}, { kind: 'read' })), id: 'call-2' }
        render(<ToolGroup kind="read" tools={[no, broken]} settled />)
        expect(screen.getByText('1 failed')).toBeVisible()
    })

    it('is a failure as before when the engine does not say who refused it', () => {
        render(<ToolCallCard tool={callOf(refused({}))} settled />)
        expect(screen.getByRole('button')).toHaveAccessibleName(/^Failed Run rm/)
        expect(screen.queryByText('You said no')).toBeNull()
    })
})
