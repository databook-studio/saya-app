import {
    parseContentBlock,
    parseLocations,
    parseToolContent,
    TOOL_KINDS,
    TOOL_STATUSES,
    type ContentBlock,
    type ToolContent,
    type ToolKind,
    type ToolLocation,
    type ToolStatus,
} from './content'
import { messageIdOf } from './results'
import { parseTurnEnded, type TurnEnded } from '../saya/ended'
import { parseToolMeta, type ReplayedStep, type SavedLine } from '../saya/tool-meta'
import { parsePhaseModelUpdate } from '../saya/phase-parse'
import type { PhaseModelUpdate } from '../saya/phase-types'
import { parseTeamUpdate, type TeamUpdate } from '../saya/team'
import { parseWorkspaceAccess, type WorkspaceAccess } from '../saya/workspace'
import { parseConfigOptions, type ConfigOption } from './config-options'
import { isObj, Reader, type Obj } from './guards'

export const SESSION_UPDATE = 'session/update'

export interface ToolCallFields {
    /** Present on a step of a reopened chat. */
    replayed?: ReplayedStep
    /** What a `remember` call saved. */
    saved?: SavedLine
    toolCallId: string
    title?: string
    kind?: ToolKind
    status?: ToolStatus
    content?: ToolContent[]
    locations?: ToolLocation[]
    rawInput?: unknown
    rawOutput?: unknown
    /** Extension data (`_meta`), kept as the engine sent it. */
    meta?: unknown
}

export interface PlanEntry {
    content: string
    priority: string
    status: 'pending' | 'in_progress' | 'completed'
}

export interface AvailableCommand {
    /** What it cannot run without: a Git folder, or a project folder. */
    needs?: 'git' | 'folder'
    name: string
    description: string
    /** What the command expects after its name (ACP `input.hint`), when the engine says. */
    inputHint?: string
    /** The engine marks a session's skill among its commands (`_meta.saya.kind`). */
    kind?: 'skill'
}

export type SessionUpdate =
    | { sessionUpdate: 'agent_message_chunk'; content: ContentBlock; messageId?: string }
    | { sessionUpdate: 'agent_thought_chunk'; content: ContentBlock }
    | {
          sessionUpdate: 'user_message_chunk'
          content: ContentBlock
          messageId?: string
          /** Set when the person did not type it (`_meta.saya.kind`). */
          kind?: MessageKind
      }
    | ({ sessionUpdate: 'tool_call'; title: string } & ToolCallFields)
    | ({ sessionUpdate: 'tool_call_update' } & ToolCallFields)
    | { sessionUpdate: 'plan'; entries: PlanEntry[] }
    | { sessionUpdate: 'usage_update'; used: number; size: number }
    | { sessionUpdate: 'available_commands_update'; availableCommands: AvailableCommand[] }
    | { sessionUpdate: 'current_mode_update'; currentModeId: string }
    | { sessionUpdate: 'config_option_update'; configOptions: ConfigOption[] }
    | {
          sessionUpdate: 'session_info_update'
          title?: string
          phaseModel?: PhaseModelUpdate
          /** A worker changed or a team message was sent (`_meta.saya.team`). */
          team?: TeamUpdate
          /** What the chat can do in its folder now (`_meta.saya.workspace`). */
          workspace?: WorkspaceAccess
          /** A replayed turn that did not finish (`_meta.saya.ended`). */
          ended?: TurnEnded
      }
    | { sessionUpdate: 'unknown'; originalType: string; raw: unknown }

const PLAN_STATUSES = ['pending', 'in_progress', 'completed'] as const

export function parseSessionUpdate(params: unknown): { sessionId: string; update: SessionUpdate } {
    const r = new Reader(SESSION_UPDATE)
    const p = r.obj(params, 'params')
    const sessionId = r.str(p, 'sessionId', 'params')
    const o = r.obj(p.update, 'params.update')
    const tag = r.str(o, 'sessionUpdate', 'params.update')
    return { sessionId, update: parseUpdate(r, o, tag) }
}

function parseUpdate(r: Reader, o: Obj, tag: string): SessionUpdate {
    const at = 'params.update'
    switch (tag) {
        case 'agent_thought_chunk':
            return { sessionUpdate: tag, content: parseContentBlock(r, o.content, `${at}.content`) }
        case 'agent_message_chunk':
        case 'user_message_chunk': {
            const content = parseContentBlock(r, o.content, `${at}.content`)
            const messageId = messageIdOf(o._meta)
            const id = messageId ? { messageId } : {}
            if (tag === 'agent_message_chunk') return { sessionUpdate: tag, content, ...id }
            const kind = messageKindOf(o._meta)
            return { sessionUpdate: tag, content, ...id, ...(kind ? { kind } : {}) }
        }
        case 'tool_call':
            return { sessionUpdate: 'tool_call', ...toolFields(r, o), title: r.str(o, 'title', at) }
        case 'tool_call_update':
            return { sessionUpdate: 'tool_call_update', ...toolFields(r, o) }
        case 'plan':
            return { sessionUpdate: 'plan', entries: planEntries(r, r.arr(o, 'entries', at)) }
        case 'usage_update':
            return {
                sessionUpdate: 'usage_update',
                used: r.num(o, 'used', at),
                size: r.num(o, 'size', at),
            }
        case 'available_commands_update':
            return {
                sessionUpdate: tag,
                availableCommands: parseCommands(r, r.arr(o, 'availableCommands', at), at),
            }
        case 'current_mode_update':
            return { sessionUpdate: tag, currentModeId: r.str(o, 'currentModeId', at) }
        case 'config_option_update':
            return {
                sessionUpdate: tag,
                configOptions: parseConfigOptions(r, o.configOptions, `${at}.configOptions`),
            }
        case 'session_info_update': {
            const title = r.optStr(o, 'title', at)
            const phaseModel = parsePhaseModelUpdate(o._meta)
            const team = parseTeamUpdate(o._meta)
            const workspace = parseWorkspaceAccess(o._meta)
            const ended = parseTurnEnded(o._meta)
            return {
                sessionUpdate: tag,
                ...(title === undefined ? {} : { title }),
                ...(phaseModel ? { phaseModel } : {}),
                ...(team ? { team } : {}),
                ...(workspace ? { workspace } : {}),
                ...(ended ? { ended } : {}),
            }
        }
        default:
            return { sessionUpdate: 'unknown', originalType: tag, raw: o }
    }
}

const isSkill = (meta: unknown): boolean =>
    isObj(meta) && isObj(meta.saya) && meta.saya.kind === 'skill'

function planEntries(r: Reader, items: unknown[]): PlanEntry[] {
    return items.map((item, i) => {
        const at = `params.update.entries[${i}]`
        const e = r.obj(item, at)
        return {
            content: r.str(e, 'content', at),
            priority: r.str(e, 'priority', at),
            status: r.oneOf(e, 'status', at, PLAN_STATUSES),
        }
    })
}

const MESSAGE_KINDS = ['planApproved', 'review'] as const
export type MessageKind = (typeof MESSAGE_KINDS)[number]
const NEEDS = ['git', 'folder'] as const

/** `_meta.saya.<key>`, when it is one of the values known here; anything else is dropped. */
function known<T extends string>(meta: unknown, key: string, values: readonly T[]): T | undefined {
    if (!isObj(meta) || !isObj(meta.saya)) return undefined
    const found = meta.saya[key]
    return values.find(value => value === found)
}

const messageKindOf = (meta: unknown) => known(meta, 'kind', MESSAGE_KINDS)

/** The entries of `availableCommands`, as an update or a folder listing carries them. */
export function parseCommands(r: Reader, list: unknown[], at: string): AvailableCommand[] {
    return list.map((item, i) => {
        const c = r.obj(item, `${at}.availableCommands[${i}]`)
        const hint = isObj(c.input) ? r.optStr(c.input, 'hint', at) : undefined
        return {
            name: r.str(c, 'name', `${at}.availableCommands[${i}]`),
            description: r.optStr(c, 'description', `${at}.availableCommands[${i}]`) ?? '',
            ...(hint ? { inputHint: hint } : {}),
            ...needsOf(c._meta),
            ...(isSkill(c._meta) ? { kind: 'skill' as const } : {}),
        }
    })
}

function needsOf(meta: unknown): { needs?: (typeof NEEDS)[number] } {
    const needs = known(meta, 'needs', NEEDS)
    return needs ? { needs } : {}
}

function toolFields(r: Reader, o: Obj): ToolCallFields {
    const at = 'params.update'
    const fields: ToolCallFields = { toolCallId: r.str(o, 'toolCallId', at) }
    const title = r.optStr(o, 'title', at)
    if (title !== undefined) fields.title = title
    if (o.kind !== undefined && o.kind !== null) fields.kind = r.oneOf(o, 'kind', at, TOOL_KINDS)
    if (o.status !== undefined && o.status !== null) {
        fields.status = r.oneOf(o, 'status', at, TOOL_STATUSES)
    }
    const content = r.optArr(o, 'content', at)
    if (content)
        fields.content = content.map((c, i) => parseToolContent(r, c, `${at}.content[${i}]`))
    const locations = parseLocations(r, r.optArr(o, 'locations', at), `${at}.locations`)
    if (locations) fields.locations = locations
    if ('rawInput' in o) fields.rawInput = o.rawInput
    if ('rawOutput' in o) fields.rawOutput = o.rawOutput
    if ('_meta' in o) {
        fields.meta = o._meta
        Object.assign(fields, parseToolMeta(o._meta))
    }
    return fields
}
