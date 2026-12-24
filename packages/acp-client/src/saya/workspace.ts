import { isObj } from '../protocol/guards'

export const WORKSPACE_ACCESS = ['writable', 'read-only', 'none'] as const

export type WorkspaceAccessKind = (typeof WORKSPACE_ACCESS)[number]

/** What a chat can do in its folder, as the engine says. Not the worker-record `readOnly` mark. */
export interface WorkspaceAccess {
    access: WorkspaceAccessKind
    /** The engine's own words for why the folder cannot be changed. */
    reason?: string
}

export const MAX_WORKSPACE_REASON_CHARS = 400

/**
 * `_meta.saya.workspace` of a result or a `session_info_update`. Undefined means unknown: absent
 * (an older engine) or unusable. It is a display aid, so a bad block is dropped, never thrown.
 */
export function parseWorkspaceAccess(meta: unknown): WorkspaceAccess | undefined {
    if (!isObj(meta) || !isObj(meta.saya) || !isObj(meta.saya.workspace)) return undefined
    const { access, reason } = meta.saya.workspace
    const known = WORKSPACE_ACCESS.find(a => a === access)
    if (!known) return undefined
    const why = typeof reason === 'string' ? reason.trim() : ''
    return why
        ? { access: known, reason: why.slice(0, MAX_WORKSPACE_REASON_CHARS) }
        : { access: known }
}
