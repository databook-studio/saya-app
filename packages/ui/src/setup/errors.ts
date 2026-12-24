import { RpcError } from '@saya/acp-client'
import { describe } from '../panel/useLoad'

export const STALE_PLAN = -32003
export const UNKNOWN_PLAN = -32002
const PROBE_RUNNING = -32001
const BAD_INPUT = -32602

export const CONFIG_CHANGED = 'The config file changed; review again'

/** The engine refused because its file moved on, or the plan was used up: plan again. */
export const needsNewPlan = (error: unknown): boolean =>
    error instanceof RpcError && (error.code === STALE_PLAN || error.code === UNKNOWN_PLAN)

export const isStale = (error: unknown): boolean =>
    error instanceof RpcError && error.code === STALE_PLAN

/** What to tell the user about a setup request that failed. The engine never echoes secrets. */
export function setupError(error: unknown): string {
    if (!(error instanceof RpcError)) return describe(error)
    if (error.code === PROBE_RUNNING)
        return 'A check is already running. Wait a moment, then try again.'
    if (error.code === STALE_PLAN) return CONFIG_CHANGED
    if (error.code === UNKNOWN_PLAN) return 'That change is no longer available. Review it again.'
    return error.code === BAD_INPUT ? error.detail : describe(error)
}

/**
 * What to tell the user about a plan the engine refused. For a plan `-32002` is a value the
 * configuration refused (out of bounds, a required answer missing), not a spent plan: its reason
 * is the useful part.
 */
export function planError(error: unknown): string {
    return error instanceof RpcError && error.code === UNKNOWN_PLAN
        ? error.detail
        : setupError(error)
}
