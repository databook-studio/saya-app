import type { ModelProfile, PhaseModels, SessionPhase } from '@saya/acp-client'
import { useState } from 'react'
import { PHASE_LABEL } from './phase-options'

type Props = {
    phases: PhaseModels
    /** The usable profiles; none yet: the list says so. */
    profiles: readonly ModelProfile[]
    /** A turn runs or a change waits: nothing can be changed now. */
    busy: boolean
    /** A per-chat override; a null profile hands the phase back to the configured role. */
    onPick(phase: SessionPhase, profile: string | null): void
    /** Present only when a role names a stronger model. */
    escalate?: { target: string | undefined; used: boolean; onEscalate(): void } | undefined
    /** Closes the model popover this sits in. */
    close(): void
}

/**
 * The "This chat" part of the model popover: the model of each phase (Plan, Build, and the
 * review model when a role sets one) and the stronger model. A phase opens the profile list; the
 * review model is set in Settings > Models, so it is only shown.
 */
export function ThisChat({ phases, profiles, busy, onPick, escalate, close }: Props) {
    const [phase, setPhase] = useState<SessionPhase>()
    const slot = phase ? phases[phase] : undefined
    return (
        <section className="saya-this-chat" aria-label="This chat">
            <h3 className="saya-field-hint">This chat</h3>
            {phase && slot ? (
                <>
                    <button
                        type="button"
                        className="saya-btn"
                        data-variant="ghost"
                        onClick={() => setPhase(undefined)}
                    >
                        Back
                    </button>
                    <div role="listbox" aria-label={`${PHASE_LABEL[phase]} model`}>
                        {profiles.map(p => (
                            <button
                                key={p.name}
                                type="button"
                                role="option"
                                aria-selected={p.name === slot.profile}
                                className="saya-btn saya-this-chat-option"
                                data-variant="ghost"
                                title={p.description}
                                onClick={() => {
                                    close()
                                    onPick(phase, p.name)
                                }}
                            >
                                {`${p.name} · ${p.model}`}
                            </button>
                        ))}
                    </div>
                    {profiles.length === 0 && (
                        <p className="saya-empty">
                            No model profiles yet. Add one in Settings &gt; Models.
                        </p>
                    )}
                    {slot.overridden && (
                        <button
                            type="button"
                            className="saya-btn"
                            data-variant="ghost"
                            onClick={() => {
                                close()
                                onPick(phase, null)
                            }}
                        >
                            Reset to configured
                        </button>
                    )}
                </>
            ) : (
                <>
                    {(['plan', 'build'] as const).map(p => (
                        <button
                            key={p}
                            type="button"
                            className="saya-btn"
                            data-variant="ghost"
                            data-active={phases.active === p || undefined}
                            disabled={busy}
                            onClick={() => setPhase(p)}
                        >
                            {`${PHASE_LABEL[p]} · ${phases[p].model}`}
                        </button>
                    ))}
                    {phases.review && (
                        <p className="saya-field-hint" title="Set in Settings > Models">
                            {`Review · ${phases.review.model}`}
                        </p>
                    )}
                    {escalate && (
                        <button
                            type="button"
                            className="saya-btn"
                            data-variant="ghost"
                            disabled={busy || escalate.used}
                            title={
                                escalate.used
                                    ? `This chat already uses ${escalate.target ?? 'it'}`
                                    : `Move this chat to ${escalate.target ?? 'the stronger model'}`
                            }
                            onClick={() => {
                                close()
                                escalate.onEscalate()
                            }}
                        >
                            Use stronger model
                        </button>
                    )}
                </>
            )}
        </section>
    )
}
