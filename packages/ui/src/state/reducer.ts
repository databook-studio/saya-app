import { stampDocuments } from './message-documents'
import type { SessionAction } from './session-action'
import type { SessionUpdate, TurnEnded } from '@saya/acp-client'
import { blockText } from './content'
import { endedText } from './ended'
import { applyPhaseUpdate } from './phases'
import { trimPictures } from './kept-pictures'
import { trimParts } from './sent-parts'
import { guardStop, STOP_NOTICES } from './engine-words'
import { pausedTurn, repeatsPause } from './paused-turn'
import { serverNews } from './server-news'
import { appendText, emptySession, newTool, pushItem, stampTurn } from './session-view'
import { REVIEW_STARTED } from './review-turn'
import { PLAN_APPROVED, userChunk } from './user-chunk'
import { NAMED_TOOLS, titleOfNamed } from './tool-labels'
import { addUsage } from './totals'
import { trackTurns } from './turn-log'
import type { SessionView, ToolCallView } from './types'
import { takeRetry } from './retry-notice'

export type { SessionAction }

/** Pure: folds one action into the view of a session. Never mutates its input. */
export function sessionReducer(view: SessionView, action: SessionAction): SessionView {
    return trackTurns(view, action, reduce(view, action))
}

function reduce(view: SessionView, action: SessionAction): SessionView {
    switch (action.type) {
        case 'update':
            return applyUpdate(view, action.update)
        case 'opened':
            return {
                ...view,
                cwd: action.cwd,
                modes: action.modes,
                configOptions: action.configOptions,
                ...(action.readOnly ? { readOnly: action.readOnly } : {}),
                ...(action.workspace ? { workspace: action.workspace } : {}),
            }
        case 'replay_started':
            return {
                ...emptySession(view.sessionId, view.cwd),
                modes: view.modes,
                configOptions: view.configOptions,
                ...(view.title ? { title: view.title } : {}),
                ...(view.totals ? { totals: view.totals } : {}),
                load: { status: 'loading' },
            }
        case 'loaded': {
            const { load: _done, ...rest } = view
            return rest
        }
        case 'load_failed':
            return { ...view, load: { status: 'failed', message: action.message } }
        case 'prompt_sent': {
            const next = pushItem(view, {
                kind: 'user',
                text: action.text,
                origin: 'local',
                ...(action.images?.length ? { images: action.images } : {}),
                ...(action.pictures?.length ? { pictures: action.pictures } : {}),
                ...(action.documents?.length ? { documents: action.documents } : {}),
                ...(action.parts ? { parts: action.parts } : {}),
            })
            return {
                ...next,
                items: trimParts(action.pictures?.length ? trimPictures(next.items) : next.items),
                turn: { status: 'running' },
                failedPrompt: undefined,
                ...(view.busy ? { busy: { ...view.busy, active: false } } : {}),
                unread: undefined,
                retry: undefined,
                serverNews: undefined,
            }
        }
        case 'prompt_busy': {
            // The engine runs a turn this app did not start: the message waits, the turn shows.
            const last = view.items.at(-1)
            const kept =
                last?.kind === 'user' && last.text === action.text
                    ? { ...view, items: view.items.slice(0, -1) }
                    : view
            const seq = (view.busy?.seq ?? 0) + 1
            return {
                ...kept,
                turn: { status: 'running' },
                busy: { text: action.text, seq, active: true },
            }
        }
        case 'prompt_done': {
            const text = STOP_NOTICES[action.stopReason]
            const read = action.documents ? stampDocuments(view, action.documents) : view
            const named = action.messageId ? stampTurn(read, action.messageId) : read
            const told = text ? pushItem(named, { kind: 'notice', level: 'info', text }) : named
            const next = action.stopped ? pausedTurn(told, action.stopped, action.spending) : told
            const totals = addUsage(view.totals, action.usage)
            return {
                ...next,
                ...(totals ? { totals } : {}),
                turn: { status: 'idle' },
                retry: undefined,
                lastStopReason: action.stopReason,
            }
        }
        case 'plan_approved':
            return pushItem(view, { kind: 'action', text: PLAN_APPROVED })
        case 'phases':
            return { ...view, phases: action.phases }
        case 'details':
            return {
                ...view,
                details: action.details,
                serverNews: serverNews(
                    view.details?.mcpServers,
                    action.details.mcpServers,
                    view.serverNews
                ),
            }
        case 'prompt_failed': {
            const { message, reason, messageId } = action
            const named = messageId ? stampTurn(view, messageId) : view
            const next = pushItem(named, {
                kind: 'notice',
                level: 'error',
                // What was refused is named first, and a file's name keeps its letters.
                text: action.handBack
                    ? message
                    : message.charAt(0).toUpperCase() + message.slice(1),
                ...(reason ? { reason } : {}),
            })
            const failedPrompt = {
                text: action.text,
                seq: (view.failedPrompt?.seq ?? 0) + 1,
                ...(action.handBack ? { handBack: true } : {}),
                ...(action.hopeless ? { hopeless: true } : {}),
            }
            return { ...next, turn: { status: 'idle' }, retry: undefined, failedPrompt }
        }
        case 'review_started': {
            const said = pushItem(view, { kind: 'notice', level: 'info', text: REVIEW_STARTED })
            return { ...said, turn: { status: 'running' }, unread: undefined }
        }
        case 'review_stopped': {
            const last = view.items.at(-1)
            const unsaid = last?.kind === 'notice' && last.text === REVIEW_STARTED
            const items = unsaid ? view.items.slice(0, -1) : view.items
            return { ...view, items, turn: { status: 'idle' } }
        }
        case 'cancel_requested':
            return view.turn.status === 'running'
                ? { ...view, turn: { status: 'cancelling' } }
                : view
        case 'unread':
            return { ...view, unread: action.kind }
        case 'seen':
            return view.unread ? { ...view, unread: undefined } : view
        case 'settings_pending':
            return { ...view, settingsPending: action.pending }
        case 'notice':
            return pushItem(view, { kind: 'notice', level: action.level, text: action.text })
    }
}

function applyUpdate(view: SessionView, update: SessionUpdate): SessionView {
    switch (update.sessionUpdate) {
        case 'agent_message_chunk': {
            if (repeatsPause(view, blockText(update.content))) return view
            const stop = guardStop(blockText(update.content))
            if (stop) return pushItem(view, { kind: 'notice', level: 'info', ...stop })
            return appendText(
                { ...view, retry: undefined, lastSaid: blockText(update.content) },
                'agent',
                blockText(update.content),
                'engine',
                update.messageId
            )
        }
        case 'agent_thought_chunk': {
            const { retry, rest } = takeRetry(blockText(update.content))
            const next = { ...view, retry }
            return rest ? appendText(next, 'thought', rest) : next
        }
        case 'user_message_chunk':
            return userChunk(view, blockText(update.content), update.messageId, update.kind)
        case 'tool_call':
        case 'tool_call_update':
            return applyTool({ ...view, retry: undefined }, update)
        case 'plan':
            return { ...view, plan: update.entries }
        case 'usage_update':
            return { ...view, usage: { used: update.used, size: update.size } }
        case 'available_commands_update':
            return { ...view, commands: update.availableCommands }
        case 'current_mode_update':
            return withMode(view, update.currentModeId)
        case 'config_option_update':
            return syncModeFromOptions({ ...view, configOptions: update.configOptions })
        case 'session_info_update':
            return applyInfo(view, update)
        case 'unknown':
            return view
    }
}

type InfoUpdate = Extract<SessionUpdate, { sessionUpdate: 'session_info_update' }>

function applyInfo(view: SessionView, update: InfoUpdate): SessionView {
    const { phaseModel, team, workspace, ended } = update
    let next = workspace ? { ...view, workspace } : view
    if (ended) next = applyEnded(next, ended)
    const phased = (v: SessionView) => (phaseModel ? applyPhaseUpdate(v, phaseModel) : v)
    // An update about a phase, the team or the folder has no title: it keeps the chat's.
    if ((phaseModel || team || workspace || ended) && update.title === undefined)
        return phased(next)
    const { title: _old, ...rest } = next
    return phased(update.title ? { ...rest, title: update.title } : rest)
}

function applyEnded(view: SessionView, ended: TurnEnded): SessionView {
    const named = ended.messageId ? stampTurn(view, ended.messageId) : view
    const level = ended.how === 'failed' ? 'error' : 'info'
    const limit = ended.stopped === 'cost' ? { limit: ended.spending ?? ('unknown' as const) } : {}
    return pushItem(named, { kind: 'notice', level, text: endedText(ended), ...limit })
}

function withMode(view: SessionView, modeId: string): SessionView {
    if (!view.modes) return view
    return { ...view, modes: { ...view.modes, currentModeId: modeId } }
}

function syncModeFromOptions(view: SessionView): SessionView {
    const mode = view.configOptions.find(o => o.id === 'mode' && o.type === 'select')
    return mode && mode.type === 'select' ? withMode(view, mode.currentValue) : view
}

type ToolUpdate = Extract<SessionUpdate, { sessionUpdate: 'tool_call' | 'tool_call_update' }>

/** A finished edit reports in words only; what it changed is kept beside them. */
function withDiffs(
    before: ToolCallView,
    after: ToolCallView,
    content: ToolCallView['content']
): ToolCallView['content'] {
    if (after.status === 'failed' || content.some(c => c.type === 'diff')) return content
    return [...before.content.filter(c => c.type === 'diff'), ...content]
}

function applyTool(view: SessionView, update: ToolUpdate): SessionView {
    const known = view.tools[update.toolCallId]
    const base: ToolCallView = known ?? newTool(update.toolCallId)
    const merged: ToolCallView = { ...base }
    if (update.title !== undefined) merged.title = update.title
    if (update.kind !== undefined) merged.kind = update.kind
    if (update.status !== undefined) merged.status = update.status
    if (update.content !== undefined) merged.content = withDiffs(base, merged, update.content)
    if (update.locations !== undefined) merged.locations = update.locations
    if ('rawInput' in update) merged.rawInput = update.rawInput
    if ('rawOutput' in update) merged.rawOutput = update.rawOutput
    if (update.title !== undefined && NAMED_TOOLS.includes(update.title)) merged.name = update.title
    if (merged.name) merged.title = titleOfNamed(merged)
    if (update.rejected) merged.rejected = true
    if (update.saved) merged.saved = update.saved
    if (update.replayed) {
        merged.replayed = update.replayed
        // The turn is long over: what never finished did not succeed.
        if (merged.status !== 'completed') merged.status = 'failed'
    }
    const withTool = { ...view, tools: { ...view.tools, [merged.id]: merged } }
    return known ? withTool : pushItem(withTool, { kind: 'tool', toolCallId: merged.id })
}
