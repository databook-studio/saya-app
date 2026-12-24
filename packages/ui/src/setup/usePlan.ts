import { useCallback, useEffect, useMemo, useState } from 'react'
import type { SetupPlan, SetupPlanRequest } from '@saya/acp-client'
import { planError } from './errors'
import type { SetupApi } from './types'

export type PlanState =
    { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; plan: SetupPlan }

/** The planned file change for a request. `replan` asks again (a stale plan is refused). */
export function usePlan(api: SetupApi, request: SetupPlanRequest) {
    const [value, setValue] = useState<PlanState>({ state: 'loading' })
    // The request is a plain value: compare it by content, so a new object does not plan again.
    const text = JSON.stringify(request)
    const stable = useMemo(() => JSON.parse(text) as SetupPlanRequest, [text])
    const ask = useCallback(() => api.plan(stable), [api, stable])
    useEffect(() => {
        let live = true
        ask().then(
            plan => live && setValue({ state: 'ready', plan }),
            (e: unknown) => live && setValue({ state: 'error', message: planError(e) })
        )
        return () => {
            live = false
        }
    }, [ask])
    const replan = useCallback(async () => {
        const plan = await ask()
        setValue({ state: 'ready', plan })
        return plan
    }, [ask])
    return { value, replan }
}
