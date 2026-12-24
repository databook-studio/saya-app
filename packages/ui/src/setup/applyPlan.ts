import type { SetupPlan } from '@saya/acp-client'
import { CONFIG_CHANGED, isStale, needsNewPlan } from './errors'
import type { SetupApi } from './types'

/**
 * Writes the plan. A plan is single-use and refused when the file moved on, so one such refusal
 * is answered by planning again and writing that; a second stale refusal asks for a new review.
 */
export async function applyPlan(
    api: SetupApi,
    plan: SetupPlan,
    replan: () => Promise<SetupPlan>
): Promise<void> {
    try {
        await api.apply(plan.planId)
        return
    } catch (error) {
        if (!needsNewPlan(error)) throw error
    }
    const fresh = await replan()
    try {
        await api.apply(fresh.planId)
    } catch (error) {
        if (isStale(error)) throw new Error(CONFIG_CHANGED)
        throw error
    }
}
