import type { Turn } from './script-details'
import type { Jobs } from './script-jobs'
import type { Choice, Wire } from './script-wire'

/** A helper the model started: its own chat under the one that started it. */
export interface Child {
    parent: string
    title: string
    prompt: string
    summary: string
}

/** What a scenario may touch besides the wire: jobs and helpers. */
export interface World {
    jobs: Jobs
    children: Map<string, Child>
    setMode(sessionId: string, mode: string): void
    /** The chat enters or leaves plan mode; set when the engine has phase models. */
    switchPhase?(sessionId: string, phase: 'plan' | 'build'): void
}

export interface Ended {
    /** What the engine said last, kept for the chat's history. */
    text: string
    edited?: boolean
}

const text = (t: string) => ({ type: 'content', content: { type: 'text', text: t } })

const CHOICES: Choice[] = [
    { optionId: 'approve_plan', name: 'Approve plan', kind: 'allow_once' },
    { optionId: 'keep_planning', name: 'Keep planning', kind: 'reject_once' },
]

const PLAN = '1. Read the notes and the timeline.\n2. Move the launch to March.\n3. Tell the team.'

/** The agent asks one question and goes on with the answer. */
export async function questionTurn(wire: Wire, id: string, turn: Turn): Promise<Ended> {
    await wire.stream(id, 'I need one detail before I change anything. ', turn)
    const options = [
        { label: 'March', description: 'The date in the latest notes' },
        { label: 'April', description: 'If the follow-ups slip' },
    ]
    const question = 'Which month should the summary use?'
    wire.update(id, {
        sessionUpdate: 'tool_call',
        toolCallId: 'q1',
        title: 'ask_user',
        kind: 'other',
        status: 'pending',
        rawInput: { question, options },
    })
    const reply = (await wire.request(
        '_saya/askUser',
        { sessionId: id, question, options, allowFreeText: true },
        turn
    )) as { answer?: unknown } | undefined
    const answer = typeof reply?.answer === 'string' ? reply.answer : undefined
    wire.update(id, {
        sessionUpdate: 'tool_call_update',
        toolCallId: 'q1',
        status: answer ? 'completed' : 'failed',
        content: [text(answer ? `the user answered: ${answer}` : 'the user skipped the question')],
    })
    const closing = answer ? `Using ${answer}.` : 'I will leave the month as it is.'
    await wire.stream(id, closing, turn)
    return { text: closing }
}

/** The agent writes a plan and waits for the person to approve it. */
export async function planTurn(wire: Wire, world: World, id: string, turn: Turn): Promise<Ended> {
    wire.update(id, { sessionUpdate: 'current_mode_update', currentModeId: 'plan' })
    world.switchPhase?.(id, 'plan')
    await wire.stream(id, PLAN, turn)
    const toolCall = {
        toolCallId: 'p1',
        title: 'Approve plan',
        kind: 'switch_mode',
        status: 'pending',
        content: [text(PLAN)],
    }
    const choice = await wire.permission(id, toolCall, CHOICES, turn)
    if (choice === 'approve_plan') {
        world.setMode(id, 'ask')
        wire.update(id, { sessionUpdate: 'current_mode_update', currentModeId: 'ask' })
        world.switchPhase?.(id, 'build')
    }
    const closing =
        choice === 'approve_plan'
            ? 'Plan approved. I will start with step one.'
            : 'I am keeping the plan open. Tell me what to change.'
    await wire.stream(id, closing, turn)
    return { text: closing }
}

/** The model hands a search to a helper, which gets a chat of its own. */
export async function helperTurn(wire: Wire, world: World, id: string, turn: Turn): Promise<Ended> {
    const child = `${id}-helper-${world.children.size + 1}`
    const title = 'Look around'
    const note = (status: string, summary?: string) =>
        wire.send({
            method: '_saya/childSession',
            params: {
                sessionId: id,
                parentSessionId: id,
                childSessionId: child,
                title,
                status,
                ...(summary ? { summary } : {}),
            },
        })
    wire.update(id, {
        sessionUpdate: 'tool_call',
        toolCallId: 'h1',
        title: 'Worker: look around',
        kind: 'other',
        status: 'pending',
        rawInput: { description: title, subagent_type: 'explore' },
    })
    note('running')
    await wire.pause()
    const summary = 'The worker found three notes about the launch and no open edits.'
    world.children.set(child, {
        parent: id,
        title,
        prompt: 'Find the notes about the launch in this folder.',
        summary,
    })
    note('done', summary)
    wire.update(id, {
        sessionUpdate: 'tool_call_update',
        toolCallId: 'h1',
        status: 'completed',
        content: [text('helper finished')],
    })
    const closing = 'The worker is done: it found three launch notes.'
    await wire.stream(id, closing, turn)
    return { text: closing }
}

/** A long-running command the person approves; it keeps running after the turn ends. */
export async function jobTurn(wire: Wire, world: World, id: string, turn: Turn): Promise<Ended> {
    const command = 'npm run build -- --watch'
    wire.update(id, {
        sessionUpdate: 'tool_call',
        toolCallId: 'j1',
        title: `Run ${command}`,
        kind: 'execute',
        status: 'pending',
        rawInput: { command },
    })
    const choice = await wire.permission(
        id,
        {
            toolCallId: 'j1',
            title: `Run ${command}`,
            kind: 'execute',
            status: 'pending',
            rawInput: { command },
        },
        [
            { optionId: 'allow', name: 'Allow once', kind: 'allow_once' },
            { optionId: 'reject', name: 'Reject', kind: 'reject_once' },
        ],
        turn
    )
    const allowed = choice === 'allow'
    if (allowed) world.jobs.start(id, command)
    wire.update(id, {
        sessionUpdate: 'tool_call_update',
        toolCallId: 'j1',
        status: allowed ? 'completed' : 'failed',
        content: [text(allowed ? 'started in the background' : 'approval was not granted')],
    })
    const closing = allowed
        ? 'The build is running in the background.'
        : 'I did not start the build.'
    await wire.stream(id, closing, turn)
    return { text: closing }
}
