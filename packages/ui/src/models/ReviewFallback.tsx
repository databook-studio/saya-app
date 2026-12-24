import { useState } from 'react'
import type { EscalationWhen, ProfilesInfo, SetupPlanRequest } from '@saya/acp-client'
import { FallbackList } from './FallbackList'
import { draftOf, reviewRequest } from './review-model'

const WHEN: readonly { value: EscalationWhen; label: string }[] = [
    { value: 'off', label: 'Off' },
    { value: 'ask', label: 'Ask me' },
    { value: 'auto', label: 'Automatically' },
]

type Props = {
    info: ProfilesInfo
    /** Called with only what changed; the caller reviews it before anything is written. */
    onSave(request: SetupPlanRequest): void
}

/**
 * Settings > Models for a version 2 engine: the model that reviews, the models to try when one is
 * unavailable, the stronger model for when a task is stuck and when it may be used, and whether
 * a review follows changes. A value a project file set is shown with its layer, not changed here.
 */
export function ReviewFallback({ info, onSave }: Props) {
    const [draft, setDraft] = useState(() => draftOf(info))
    const usable = info.profiles.filter(p => p.usable)
    const request = reviewRequest(info, draft)
    const locked = (editable: boolean | undefined) => editable === false
    const roleSelect = (
        role: 'review' | 'escalate',
        label: string,
        none: string
    ): React.ReactNode => {
        const binding = info.roles[role]
        if (locked(binding?.editable))
            return (
                <>
                    {binding?.profile} <span className="saya-badge">{binding?.layer}</span>
                </>
            )
        return (
            <select
                className="saya-input"
                aria-label={label}
                value={draft[role]}
                onChange={event => setDraft({ ...draft, [role]: event.target.value })}
            >
                <option value="">{none}</option>
                {usable.map(p => (
                    <option key={p.name} value={p.name}>
                        {p.name}
                    </option>
                ))}
            </select>
        )
    }
    return (
        <section aria-labelledby="saya-review-title">
            <h3 id="saya-review-title" className="saya-section-title">
                Review and fallback
            </h3>
            <div className="saya-field">
                <span className="saya-field-label">Review</span>
                {roleSelect('review', 'Review profile', 'Same as building')}
                <label className="saya-check">
                    <input
                        type="checkbox"
                        checked={draft.auto}
                        disabled={locked(info.reviewAuto?.editable)}
                        onChange={event => setDraft({ ...draft, auto: event.target.checked })}
                    />
                    Review after changes
                </label>
            </div>
            <div className="saya-field">
                <span className="saya-field-label">If a model is unavailable, try</span>
                <FallbackList
                    list={draft.fallback}
                    profiles={usable}
                    locked={locked(info.fallback?.editable)}
                    onChange={fallback => setDraft({ ...draft, fallback })}
                />
                {info.fallback && locked(info.fallback.editable) && (
                    <span className="saya-badge">{info.fallback.layer}</span>
                )}
            </div>
            <div className="saya-field">
                <span className="saya-field-label">When stuck, switch to</span>
                {roleSelect('escalate', 'Stronger model profile', 'None')}
                <select
                    className="saya-input"
                    aria-label="When stuck"
                    value={draft.when}
                    disabled={locked(info.escalateWhen?.editable)}
                    onChange={event =>
                        setDraft({ ...draft, when: event.target.value as EscalationWhen })
                    }
                >
                    {WHEN.map(w => (
                        <option key={w.value} value={w.value}>
                            {w.label}
                        </option>
                    ))}
                </select>
            </div>
            <div className="saya-field-actions">
                <button
                    type="button"
                    className="saya-btn"
                    data-variant="primary"
                    disabled={Object.keys(request).length === 0}
                    onClick={() => onSave(request)}
                >
                    Save review and fallback
                </button>
            </div>
        </section>
    )
}
