import type { PermissionRequest } from '@saya/acp-client'
import { useId } from 'react'
import type { PendingApproval } from '../state/approvals'
import { visible } from '../utils/visible'
import { InView } from './InView'
import { useCard } from './useCard'
import { Markdown } from './Markdown'

export const APPROVE_PLAN = 'approve_plan'
export const KEEP_PLANNING = 'keep_planning'

/** The engine's end-of-plan request: a `switch_mode` call offering approve and keep planning. */
export const isPlanApproval = (request: PermissionRequest): boolean =>
    request.toolCall.kind === 'switch_mode' &&
    request.options.some(o => o.optionId === APPROVE_PLAN) &&
    request.options.some(o => o.optionId === KEEP_PLANNING)

type Props = {
    approval: PendingApproval
    /** How many more requests wait behind this one. */
    waiting: number
    onChoose: (id: number, optionId: string) => void
    onDeny: (id: number) => void
    onOpenLink: (url: string) => void
}

const planText = (request: PermissionRequest): string =>
    (request.toolCall.content ?? [])
        .flatMap(c => (c.type === 'content' && c.content.type === 'text' ? [c.content.text] : []))
        .join('\n\n')

/**
 * The plan the agent wrote, for the person to approve before it acts. Only a click on
 * Approve plan leaves plan mode; Escape inside the card stays in plan mode.
 */
export function PlanApprovalCard({ approval, waiting, onChoose, onDeny, onOpenLink }: Props) {
    const { id, request } = approval
    const titleId = useId()
    const plan = visible(planText(request))

    const { ref, said } = useCard(id, 'Plan ready, approval needed', () => onDeny(id))

    return (
        <section
            ref={ref}
            tabIndex={-1}
            role="alertdialog"
            aria-labelledby={titleId}
            className="saya-approval saya-plan-approval"
        >
            <span className="saya-sr-only" aria-live="assertive">
                {said}
            </span>
            <h2 id={titleId} className="saya-approval-title">
                Plan ready
            </h2>
            <p className="saya-approval-desc">
                Nothing has changed yet. Approve it to let the agent carry it out, or keep planning.
            </p>
            <InView>
                {/* A box that scrolls has to be reachable from the keyboard. */}
                {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
                <div tabIndex={0} className="saya-plan-text">
                    {plan ? (
                        <Markdown text={plan} onOpenLink={onOpenLink} />
                    ) : (
                        <p>(The plan is empty.)</p>
                    )}
                </div>
            </InView>
            {waiting > 0 && (
                <p className="saya-empty">{`${waiting} more waiting after this one.`}</p>
            )}
            <div className="saya-approval-actions">
                <button
                    type="button"
                    className="saya-btn"
                    data-variant="primary"
                    onClick={() => onChoose(id, APPROVE_PLAN)}
                >
                    Approve plan
                </button>
                <button
                    type="button"
                    className="saya-btn"
                    onClick={() => onChoose(id, KEEP_PLANNING)}
                >
                    Keep planning
                </button>
            </div>
        </section>
    )
}
