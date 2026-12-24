import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { openShell } from '../../test/pages-engine'
import { sessionReducer } from '../state/reducer'
import { changedFiles, toolsInOrder } from '../state/selectors'
import { emptySession } from '../state/session-view'

const step = (id: string, over: object, saya: object = {}) => ({
    sessionUpdate: 'tool_call' as const,
    toolCallId: id,
    title: `Run ${id}`,
    kind: 'execute' as const,
    status: 'completed' as const,
    locations: [],
    ...over,
    meta: undefined,
    replayed: {
        linesAdded: 0,
        linesRemoved: 0,
        stepsDropped: 0,
        ...saya,
    },
})

const card = (title: string) => screen.getByRole('article', { name: `Tool call: ${title}` })

async function shell() {
    const ctx = await openShell({})
    const send = (id: string, title: string, kind: string, saya: object) =>
        ctx.engine.update('s1', {
            sessionUpdate: 'tool_call',
            toolCallId: id,
            title,
            kind,
            status: id === 'bad' ? 'failed' : 'completed',
            locations: [],
            _meta: { saya: { replayed: true, ...saya } },
        })
    act(() => {
        send('run', 'Run cargo test', 'execute', { command: 'cargo test', stepsDropped: 3 })
        send('edit', 'Edit cart.py', 'edit', { linesAdded: 4, linesRemoved: 1 })
        send('bad', 'Run make', 'execute', {})
    })
    return ctx
}

describe('steps of a reopened chat', () => {
    it('shows the command and the line counts, and nothing else to open', async () => {
        await shell()
        expect(await screen.findByText('3 earlier steps not kept')).toBeInTheDocument()
        await userEvent.click(within(card('Run cargo test')).getByRole('button'))
        expect(within(card('Run cargo test')).getByText('cargo test')).toBeInTheDocument()
        expect(within(card('Run cargo test')).queryByText('Arguments')).toBeNull()
        expect(card('Edit cart.py')).toHaveTextContent('+4')
        expect(card('Edit cart.py')).toHaveTextContent('−1')
        expect(within(card('Edit cart.py')).queryByRole('button')).toBeNull()
        expect(card('Run make')).toHaveTextContent('Failed')
    })

    it('is not this run’s activity or changes', () => {
        const view = sessionReducer(emptySession('s1'), {
            type: 'update',
            update: step('edit', {
                content: [{ type: 'diff', path: '/w/a', oldText: '', newText: 'x' }],
            }),
        })
        expect(view.items).toHaveLength(1)
        expect(toolsInOrder(view)).toEqual([])
        expect(changedFiles(view)).toEqual([])
    })

    it('never shows as running, even if the engine left the status out', () => {
        const view = sessionReducer(emptySession('s1'), {
            type: 'update',
            update: { ...step('x', {}), status: undefined as never },
        })
        expect(view.tools.x?.status).toBe('failed')
    })
})
