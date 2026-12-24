import { useState } from 'react'
import type { EscalationWhen, ProfilesInfo, SetupPlanRequest } from '@saya/acp-client'
import { Group, Row, Select, SelectRow, SwitchRow } from '../settings/kit'
import { FallbackList } from './FallbackList'
import { layerWords } from './layer-words'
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
 * The model that reviews, the models to try when one is unavailable, the stronger model for when a
 * task is stuck and when it may be used, and whether a review follows changes. A value a project
 * file set is shown with who set it, not changed here.
 */
export function ReviewFallback({ info, onSave }: Props) {
    const [draft, setDraft] = useState(() => draftOf(info))
    const usable = info.profiles.filter(p => p.usable)
    const request = reviewRequest(info, draft)
    const locked = (editable: boolean | undefined) => editable === false
    const said = (hint: string, layer: string | undefined) => {
        const words = layer && layerWords(layer)
        return words ? `${hint} ${words}.` : hint
    }
    const jobRow = (role: 'review' | 'escalate', label: string, hint: string, none: string) => {
        const binding = info.roles[role]
        const help = said(hint, binding?.layer)
        if (locked(binding?.editable))
            return (
                <Row label={label} help={help}>
                    <span className="saya-help">{binding?.profile}</span>
                </Row>
            )
        return (
            <SelectRow
                label={label}
                help={help}
                value={draft[role]}
                onChange={value => setDraft({ ...draft, [role]: value })}
            >
                <option value="">{none}</option>
                {usable.map(p => (
                    <option key={p.name} value={p.name}>
                        {p.name}
                    </option>
                ))}
            </SelectRow>
        )
    }
    return (
        <section aria-label="Review and fallback" className="saya-group">
            <h3 className="saya-heading">Review and fallback</h3>
            <Group>
                {jobRow('review', 'Review', 'Checks finished work.', 'Same as doing the work')}
                <SwitchRow
                    label="Review after changes"
                    help={said('After a reply that changed files.', info.reviewAuto?.layer)}
                    checked={draft.auto}
                    disabled={locked(info.reviewAuto?.editable)}
                    onChange={auto => setDraft({ ...draft, auto })}
                />
                <div className="saya-settings-row">
                    <div className="saya-row-text">
                        <span className="saya-label">When a model fails</span>
                        <p className="saya-help">
                            {said('Tried in this order.', info.fallback?.layer)}
                        </p>
                        <FallbackList
                            list={draft.fallback}
                            profiles={usable}
                            locked={locked(info.fallback?.editable)}
                            onChange={fallback => setDraft({ ...draft, fallback })}
                        />
                    </div>
                </div>
                {jobRow('escalate', 'Stronger model', 'For a task that is stuck.', 'None')}
                <Row label="When stuck" labelFor="saya-when-stuck" help="Whether to switch to it.">
                    <Select
                        id="saya-when-stuck"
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
                    </Select>
                </Row>
            </Group>
            <div className="saya-actions">
                <button
                    type="button"
                    className="saya-btn"
                    disabled={Object.keys(request).length === 0}
                    onClick={() => onSave(request)}
                >
                    Save review and fallback
                </button>
            </div>
        </section>
    )
}
