import type { ModelProfile } from '@saya/acp-client'
import { providerName } from '../utils/provider-name'

type Props = {
    profiles: readonly ModelProfile[]
    onNew(): void
    onEdit(profile: ModelProfile): void
    onRemove(profile: ModelProfile): void
}

/** The named model profiles: what each is, which file layer declared it, and whether it works. */
export function ProfileList({ profiles, onNew, onEdit, onRemove }: Props) {
    return (
        <section aria-labelledby="saya-profiles-title">
            <h3 id="saya-profiles-title" className="saya-section-title">
                Model profiles
            </h3>
            {profiles.length === 0 && (
                <p className="saya-empty">
                    No profiles yet. A profile names a model so a role or a chat can use it.
                </p>
            )}
            <ul className="saya-provider-list" aria-label="Profiles">
                {profiles.map(p => (
                    <li key={p.name} className="saya-profile-row">
                        <div className="saya-profile-main">
                            <span className="saya-provider-name">{p.name}</span>
                            <span className="saya-mono">{`${providerName(p.provider)} · ${p.model}`}</span>
                            <span className="saya-badge">{p.layer}</span>
                            <span
                                className="saya-badge"
                                data-tone={p.usable ? 'success' : undefined}
                            >
                                {p.usable ? 'Usable' : 'Not usable'}
                            </span>
                        </div>
                        {p.description && <p className="saya-field-hint">{p.description}</p>}
                        {p.problem && (
                            <p className="saya-field-hint" role="note">
                                {p.problem}
                            </p>
                        )}
                        {p.editable && (
                            <div className="saya-field-actions">
                                <button
                                    type="button"
                                    className="saya-btn"
                                    aria-label={`Edit ${p.name}`}
                                    onClick={() => onEdit(p)}
                                >
                                    Edit
                                </button>
                                <button
                                    type="button"
                                    className="saya-btn"
                                    data-variant="ghost"
                                    aria-label={`Remove ${p.name}`}
                                    onClick={() => onRemove(p)}
                                >
                                    Remove
                                </button>
                            </div>
                        )}
                    </li>
                ))}
            </ul>
            <div className="saya-field-actions">
                <button type="button" className="saya-btn" data-variant="primary" onClick={onNew}>
                    New profile
                </button>
            </div>
        </section>
    )
}
