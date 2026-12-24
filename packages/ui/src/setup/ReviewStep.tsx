import { useState } from 'react'
import type { SetupPlanRequest } from '@saya/acp-client'
import { SettingsPage, StepFooter, type SettingsPageProps } from '../settings/kit'
import { applyPlan } from './applyPlan'
import { settingName } from './change-words'
import { setupError } from './errors'
import { PlanSummary, type Who } from './PlanSummary'
import type { SetupApi } from './types'
import { usePlan } from './usePlan'

type Props = {
    api: SetupApi
    /** What to plan: a provider choice, or advanced settings alone. */
    request: SetupPlanRequest
    /** Said above the sentences, where they do not say what the change is for. */
    title?: string | undefined
    /** For a provider choice: how to name it, and where its key is read from. */
    who?: Who | undefined
    /** The settings this change is about: a plan that would touch any other cannot be saved. */
    only?: readonly string[] | undefined
    /** A page of its own; absent, the review sits inside the page that asked. */
    page?: Omit<SettingsPageProps, 'children' | 'footer'> | undefined
    onBack(): void
    onSaved(): void
}

/**
 * The change a choice will make, in words, before anything is written. The key was handled on the
 * step before: this one only says where it is. Save writes exactly the plan.
 */
export function ReviewStep(props: Props) {
    const { api, request, title, who, only, page, onBack, onSaved } = props
    const { value: planned, replan } = usePlan(api, request)
    const [busy, setBusy] = useState(false)
    const [failure, setFailure] = useState<string>()
    const beyond =
        only && planned.state === 'ready'
            ? planned.plan.changes.filter(c => !only.includes(c.path))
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
    const foot = (
        <StepFooter onBack={onBack}>
            <button
                type="button"
                className="saya-btn"
                data-variant="primary"
                disabled={planned.state !== 'ready' || busy || beyond.length > 0}
                onClick={() => void save()}
            >
                Save
            </button>
        </StepFooter>
    )
    const body = (
        <>
            {title && <h3 className="saya-heading">{title}</h3>}
            {planned.state === 'loading' && <p role="status">Preparing the change…</p>}
            {planned.state === 'error' && (
                <p className="saya-banner" role="alert" data-level="error">
                    {planned.message}
                </p>
            )}
            {planned.state === 'ready' && (
                <PlanSummary plan={planned.plan} request={request} who={who} />
            )}
            {beyond.length > 0 && (
                <p className="saya-banner" role="alert" data-level="error">
                    {`This would also change ${beyond.map(c => settingName(c.path)).join(', ')}. Change the model on the provider's page instead.`}
                </p>
            )}
            {failure && (
                <p className="saya-banner" role="alert" data-level="error">
                    {failure}
                </p>
            )}
        </>
    )
    if (page)
        return (
            <SettingsPage {...page} footer={foot}>
                {body}
            </SettingsPage>
        )
    return (
        <>
            {body}
            {foot}
        </>
    )
}
