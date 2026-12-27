import type { TeamApply, TeamControlAction, TeamReview } from '@saya/acp-client'
import { useContext, useState } from 'react'
import { isFinished, type ChildSession } from '../state/children'
import { errorMessage } from '../state/engine-status'
import { cutOffText, limitOf } from '../state/helper-end'
import { SpendingSettingsContext } from '../transcript/provider-settings'
import { elapsedLabel, filesSummary, modelChip, STATUS_LABEL, tokensLabel } from './format'
import { MessageBox } from './MessageBox'
import { ReviewPanel } from './ReviewPanel'
import { WorkerControls } from './WorkerControls'

/** What a card can do on an engine with the version 2 team surface. */
export interface WorkerActions {
    maxBytes: number
    send: (workerId: string, text: string) => Promise<void>
    control: (workerId: string, action: TeamControlAction) => Promise<void>
    review: (workerId: string, signal: AbortSignal) => Promise<TeamReview>
    apply: (workerId: string) => Promise<TeamApply>
}

type Props = {
    worker: ChildSession
    elapsed: number
    /** Messages this worker wrote that the person has not seen in the timeline. */
    unread?: number
    onOpen: (workerId: string) => void
    /** Absent before version 2: the card shows what the engine announced and can be opened. */
    actions?: WorkerActions | undefined
}

/** One worker: who it is, what it is doing, what it touched, and (version 2) a way to talk to it. */
export function WorkerCard({ worker, elapsed, unread = 0, onOpen, actions }: Props) {
    const name = worker.label || worker.title
    const chip = modelChip(worker)
    const { shown, more } = filesSummary(worker.files ?? [])
    const [error, setError] = useState<string | undefined>()
    const [busy, setBusy] = useState(false)
    const [reviewing, setReviewing] = useState(false)
    // Pause and stop are asked, then announced: held until the status moves on.
    const [asked, setAsked] = useState<{ action: TeamControlAction; from: string } | undefined>()
    const pending = asked && asked.from === worker.status ? asked.action : undefined
    const openSpending = useContext(SpendingSettingsContext)
    const limit = limitOf(worker)
    const cutOff = cutOffText(worker)
    const live = !isFinished(worker.status)
    const tokens = tokensLabel(worker.tokens)

    const control = async (action: TeamControlAction) => {
        if (!actions) return
        setBusy(true)
        setError(undefined)
        try {
            await actions.control(worker.id, action)
            if (action !== 'resume') setAsked({ action, from: worker.status })
        } catch (e) {
            setError(errorMessage(e))
        } finally {
            setBusy(false)
        }
    }

    return (
        <li className="saya-team-card" aria-label={name} data-status={worker.status}>
            <div className="saya-team-head">
                <strong className="saya-team-name">{name}</strong>
                <span className="saya-team-status" data-status={worker.status}>
                    {cutOff ? 'Stopped' : STATUS_LABEL[worker.status]}
                </span>
                {unread > 0 && <span className="saya-team-unread">{`${unread} unread`}</span>}
                <span className="saya-team-time">{elapsedLabel(elapsed)}</span>
            </div>
            <div className="saya-team-tags">
                {chip && (
                    <span className="saya-team-chip" title={worker.profile}>
                        {chip}
                    </span>
                )}
                {worker.allowWrite && <span className="saya-team-chip">Can edit files</span>}
                {(worker.skills ?? []).map(skill => (
                    <span key={skill} className="saya-team-chip" data-kind="skill">
                        {skill}
                    </span>
                ))}
            </div>
            {cutOff && (
                <p className="saya-team-step">
                    {`${cutOff.charAt(0).toUpperCase()}${cutOff.slice(1)}. What this worker did is kept${limit ? ': raise the limit, then ask for the rest' : ''}.`}
                </p>
            )}
            {live && worker.step && <p className="saya-team-step">{worker.step}</p>}
            {tokens && <p className="saya-team-tokens">{tokens}</p>}
            {shown.length > 0 && (
                <ul className="saya-team-files" aria-label={`Files touched by ${name}`}>
                    {shown.map(file => (
                        <li key={file} className="saya-mono">
                            {file}
                        </li>
                    ))}
                    {more > 0 && <li>{`${more} more`}</li>}
                </ul>
            )}
            <div className="saya-team-actions">
                <button
                    type="button"
                    className="saya-btn"
                    aria-label={`Open ${name}`}
                    onClick={() => onOpen(worker.id)}
                >
                    Open
                </button>
                {limit && openSpending && (
                    <button
                        type="button"
                        className="saya-btn"
                        onClick={() => openSpending({ limit })}
                    >
                        Raise the limit
                    </button>
                )}
                {actions && worker.allowWrite && worker.hasChanges && !reviewing && (
                    <button
                        type="button"
                        className="saya-btn"
                        aria-label={`Review changes from ${name}`}
                        onClick={() => setReviewing(true)}
                    >
                        Review changes
                    </button>
                )}
                {actions && live && (
                    <WorkerControls
                        name={name}
                        status={worker.status}
                        busy={busy}
                        pending={pending}
                        onControl={action => void control(action)}
                    />
                )}
            </div>
            {actions && reviewing && (
                <ReviewPanel
                    name={name}
                    review={signal => actions.review(worker.id, signal)}
                    apply={() => actions.apply(worker.id)}
                    onClose={() => setReviewing(false)}
                />
            )}
            {error && (
                <p role="alert" className="saya-team-error">
                    {error}
                </p>
            )}
            {actions && live && (
                <MessageBox
                    name={name}
                    maxBytes={actions.maxBytes}
                    onSend={text => actions.send(worker.id, text)}
                />
            )}
        </li>
    )
}
