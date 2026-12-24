import { useState } from 'react'
import type { SetupPlanRequest } from '@saya/acp-client'
import { applyPlan } from './applyPlan'
import { ChangeTable } from './ChangeTable'
import { setupError } from './errors'
import type { SetupApi } from './types'
import { usePlan } from './usePlan'

type Props = {
    api: SetupApi
    /** What to plan: a provider choice, or advanced settings alone. */
    request: SetupPlanRequest
    /** The heading: what the change is for. */
    title: string
    onBack(): void
    onSaved(): void
}

/**
 * The change the choice will make to the config file, shown before anything is written. The key
 * was handled on the provider page: this step only names its entry. Save writes exactly the plan.
 */
export function ReviewStep({ api, request, title, onBack, onSaved }: Props) {
    const { value: planned, replan } = usePlan(api, request)
    const [busy, setBusy] = useState(false)
    const [failure, setFailure] = useState<string>()
    const save = async () => {
        if (planned.state !== 'ready') return
        setBusy(true)
        setFailure(undefined)
        try {
            await applyPlan(api, planned.plan, replan)
            onSaved()
        } catch (e) {
            setFailure(setupError(e))
        } finally {
            setBusy(false)
        }
    }
    return (
        <>
            <h3 className="saya-section-title">{title}</h3>
            {planned.state === 'loading' && <p role="status">Preparing the change…</p>}
            {planned.state === 'error' && (
                <p className="saya-banner" role="alert" data-level="error">
                    {planned.message}
                </p>
            )}
            {planned.state === 'ready' && <ChangeTable plan={planned.plan} />}
            {failure && (
                <p className="saya-banner" role="alert" data-level="error">
                    {failure}
                </p>
            )}
            <div className="saya-field-actions">
                <button
                    type="button"
                    className="saya-btn"
                    data-variant="primary"
                    disabled={planned.state !== 'ready' || busy}
                    onClick={() => void save()}
                >
                    Save
                </button>
                <button type="button" className="saya-btn" data-variant="ghost" onClick={onBack}>
                    Back
                </button>
            </div>
        </>
    )
}
