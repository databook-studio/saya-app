import { useState } from 'react'
import type { SetupPlanRequest } from '@saya/acp-client'
import { applyPlan } from './applyPlan'
import { ChangeTable, labelOf } from './ChangeTable'
import { setupError } from './errors'
import type { SetupApi } from './types'
import { usePlan } from './usePlan'

type Props = {
    api: SetupApi
    /** What to plan: a provider choice, or advanced settings alone. */
    request: SetupPlanRequest
    /** The heading: what the change is for. */
    title: string
    /** The settings this change is about: a plan that would touch any other cannot be saved. */
    only?: readonly string[] | undefined
    onBack(): void
    onSaved(): void
}

/**
 * The change the choice will make to the config file, shown before anything is written. The key
 * was handled on the provider page: this step only names its entry. Save writes exactly the plan.
 */
export function ReviewStep({ api, request, title, only, onBack, onSaved }: Props) {
    const { value: planned, replan } = usePlan(api, request)
    const [busy, setBusy] = useState(false)
    const [failure, setFailure] = useState<string>()
    const beyond =
        only && planned.state === 'ready'
            ? planned.plan.changes.filter(c => !only.includes(c.path)).map(c => labelOf(c.path))
            : []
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
            <h3 className="saya-heading">{title}</h3>
            {planned.state === 'loading' && <p role="status">Preparing the change…</p>}
            {planned.state === 'error' && (
                <p className="saya-banner" role="alert" data-level="error">
                    {planned.message}
                </p>
            )}
            {planned.state === 'ready' && <ChangeTable plan={planned.plan} />}
            {beyond.length > 0 && (
                <p className="saya-banner" role="alert" data-level="error">
                    {`This would also change ${beyond.join(', ')}. Change the model on the provider's page instead.`}
                </p>
            )}
            {failure && (
                <p className="saya-banner" role="alert" data-level="error">
                    {failure}
                </p>
            )}
            <div className="saya-actions">
                <button
                    type="button"
                    className="saya-btn"
                    data-variant="primary"
                    disabled={planned.state !== 'ready' || busy || beyond.length > 0}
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
