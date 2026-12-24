import { describe, expect, it } from 'vitest'
import { sessionReducer, type SessionAction } from './reducer'
import { emptySession } from './session-view'
import { turnChanges } from './turn-changes'

const build = (...actions: SessionAction[]) =>
    actions.reduce(sessionReducer, emptySession('s1', '/w'))
const update = (u: Record<string, unknown>): SessionAction => ({
    type: 'update',
    update: u as never,
})
const edit = (
    id: string,
    path: string,
    oldText: string | null,
    newText: string,
    status = 'completed'
) =>
    update({
        sessionUpdate: 'tool_call',
        toolCallId: id,
        title: `Edit ${id}`,
        kind: 'edit',
        status,
        content: [{ type: 'diff', path, oldText, newText }],
    })
const say = (t: string) =>
    update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: t } })
const send = (text: string): SessionAction => ({ type: 'prompt_sent', text })
const done: SessionAction = { type: 'prompt_done', stopReason: 'end_turn' }

const ends = (view: ReturnType<typeof build>) => view.turnLog!.turns.map(t => t.afterId)

describe('turnChanges', () => {
    it('lists the files the turn edited with their line counts', () => {
        const view = build(
            send('go'),
            edit('a', '/w/a.md', 'x\n', 'x\ny\n'),
            edit('b', '/w/b.md', null, '1\n2\n3\n'),
            say('done'),
            done
        )
        expect(turnChanges(view.items, view.tools, ends(view)[0]!)).toEqual([
            { path: '/w/a.md', added: 1, removed: 0 },
            { path: '/w/b.md', added: 3, removed: 0 },
        ])
    })

    it('adds up several edits to one file and keeps the order of first touch', () => {
        const view = build(
            send('go'),
            edit('a', '/w/a.md', 'x\n', 'y\n'),
            edit('b', '/w/b.md', null, '1\n'),
            edit('c', '/w/a.md', 'y\n', 'y\nz\n'),
            done
        )
        expect(turnChanges(view.items, view.tools, ends(view)[0]!)).toEqual([
            { path: '/w/a.md', added: 2, removed: 1 },
            { path: '/w/b.md', added: 1, removed: 0 },
        ])
    })

    it('counts only this turn, not an earlier one', () => {
        const view = build(
            send('one'),
            edit('a', '/w/a.md', null, 'x\n'),
            done,
            send('two'),
            edit('b', '/w/b.md', null, 'y\n'),
            done
        )
        const [first, second] = ends(view)
        expect(turnChanges(view.items, view.tools, first!).map(f => f.path)).toEqual(['/w/a.md'])
        expect(turnChanges(view.items, view.tools, second!).map(f => f.path)).toEqual(['/w/b.md'])
    })

    it('leaves out edits that were not applied and turns that edited nothing', () => {
        const view = build(
            send('go'),
            edit('a', '/w/a.md', null, 'x\n', 'failed'),
            edit('b', '/w/b.md', null, 'x\n', 'pending'),
            done
        )
        expect(turnChanges(view.items, view.tools, ends(view)[0]!)).toEqual([])
        const talk = build(send('hi'), say('hello'), done)
        expect(turnChanges(talk.items, talk.tools, ends(talk)[0]!)).toEqual([])
    })

    it('knows nothing of an item that is not there', () => {
        const view = build(send('go'), edit('a', '/w/a.md', null, 'x\n'), done)
        expect(turnChanges(view.items, view.tools, 'nope')).toEqual([])
    })
})
