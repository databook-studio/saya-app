import { FOLDER, NOTES_NEW, NOTES_OLD, SHELL_OUTPUT } from './script-data'

type Frame = Record<string, unknown>

/** Canned `session/update` payloads shared by the replay and the live turn. */
export function planFrame(a: string, b: string): Frame {
    return {
        sessionUpdate: 'plan',
        entries: [
            { content: 'Read the notes', priority: 'medium', status: 'completed' },
            { content: 'Update summary.md', priority: 'high', status: a },
            { content: 'Report back', priority: 'low', status: b },
        ],
    }
}

export function readFrames(): Frame[] {
    return [
        {
            sessionUpdate: 'tool_call',
            toolCallId: 't1',
            title: 'Read notes.md',
            kind: 'read',
            status: 'completed',
            locations: [{ path: `${FOLDER}/notes.md`, line: 1 }],
            content: [{ type: 'content', content: { type: 'text', text: NOTES_OLD } }],
        },
    ]
}

export function shellFrames(): Frame[] {
    return [
        {
            sessionUpdate: 'tool_call',
            toolCallId: 't3',
            title: 'Ran grep -n "Launch" notes.md',
            kind: 'execute',
            status: 'completed',
            rawInput: { command: 'grep -n "Launch" notes.md' },
            content: [{ type: 'content', content: { type: 'text', text: SHELL_OUTPUT } }],
        },
    ]
}

export function editCall(status: string): Frame {
    const diff = {
        type: 'diff',
        path: `${FOLDER}/summary.md`,
        oldText: NOTES_OLD,
        newText: NOTES_NEW,
    }
    return {
        toolCallId: 't2',
        title: 'Edit summary.md',
        kind: 'edit',
        status,
        content: [diff],
        locations: [{ path: `${FOLDER}/summary.md` }],
        rawInput: { path: `${FOLDER}/summary.md` },
    }
}

/** Three more reads straight after the first: the transcript folds the run into one line. */
export function extraReads(): Frame[] {
    return ['plan.md', 'timeline.md', 'checklist.md'].map((name, i) => ({
        sessionUpdate: 'tool_call',
        toolCallId: `r${i + 1}`,
        title: `Read launch/${name}`,
        kind: 'read',
        status: 'completed',
        locations: [{ path: `${FOLDER}/launch/${name}` }],
        content: [{ type: 'content', content: { type: 'text', text: `Contents of ${name}.` } }],
    }))
}
