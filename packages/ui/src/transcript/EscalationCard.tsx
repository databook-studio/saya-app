import type { PermissionOption, PermissionRequest } from '@saya/acp-client'
import { useId } from 'react'
import type { PendingApproval } from '../state/approvals'
import { visible } from '../utils/visible'
import { useCard } from './useCard'

type Props = {
    approval: PendingApproval
    /** How many more requests wait behind this one. */
    waiting: number
    onChoose: (id: number, optionId: string) => void
    onDeny: (id: number) => void
}

/** The engine's ask to move the current task to a stronger model. */
export const isEscalation = (request: PermissionRequest): boolean =>
    request.escalation !== undefined

const isAllow = (o: PermissionOption) => o.kind === 'allow_once'
const isReject = (o: PermissionOption) => o.kind === 'reject_once' || o.kind === 'reject_always'

/**
 * "Switch to <model> for this task?" with the engine's one line of why. Only a click on Allow
 * switches; Escape inside the card, or Keep going without an offered option, denies.
 */
export function EscalationCard({ approval, waiting, onChoose, onDeny }: Props) {
    const { id, request } = approval
    const ask = request.escalation
    const titleId = useId()
    const allow = request.options.find(isAllow)
    const keep = request.options.find(isReject)

    const { ref, said } = useCard(id, 'Approval needed to switch models', () => onDeny(id))

    return (
        <section
            ref={ref}
            tabIndex={-1}
            role="alertdialog"
            aria-labelledby={titleId}
            className="saya-approval"
        >
            <span className="saya-sr-only" aria-live="assertive">
                {said}
            </span>
            <h2 id={titleId} className="saya-approval-title">
                {`Switch to ${visible(ask?.model ?? 'a stronger model')} for this task?`}
            </h2>
            <p className="saya-approval-desc">
                {visible(ask?.reason || 'The current model looks stuck on this task.')}
            </p>
            <p className="saya-field-hint">
                The rest of this task, and this chat, will use it until you change the model.
            </p>
            {waiting > 0 && (
                <p className="saya-empty">{`${waiting} more waiting after this one.`}</p>
            )}
            <div className="saya-approval-actions">
                {allow && (
                    <button
                        type="button"
                        className="saya-btn"
                        data-variant="primary"
                        onClick={() => onChoose(id, allow.optionId)}
                    >
                        Allow
                    </button>
                )}
                <button
                    type="button"
                    className="saya-btn"
                    onClick={() => (keep ? onChoose(id, keep.optionId) : onDeny(id))}
                >
                    Keep going
                </button>
            </div>
        </section>
    )
}
