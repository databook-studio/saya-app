import { useState } from 'react'
import type { PhaseRole, ProfilesInfo } from '@saya/acp-client'
import { roleChanges } from './profile-model'
import type { RoleChanges } from '@saya/acp-client'

const ROLES: readonly { role: PhaseRole; label: string; hint: string }[] = [
    { role: 'plan', label: 'Plan', hint: 'While a chat is planning' },
    { role: 'build', label: 'Build', hint: 'Everything outside planning' },
    { role: 'side', label: 'Summaries', hint: 'Titles, summaries and compaction' },
]

type Props = {
    info: ProfilesInfo
    /** Called with only what changed; `null` removes a role. */
    onSave(changes: RoleChanges): void
}

/** Which profile each role uses. "Main model" is no role: the chat's own model. */
export function RolesTable({ info, onSave }: Props) {
    const [draft, setDraft] = useState<Record<PhaseRole, string>>(() => ({
        plan: info.roles.plan?.profile ?? '',
        build: info.roles.build?.profile ?? '',
        side: info.roles.side?.profile ?? '',
    }))
    const usable = info.profiles.filter(p => p.usable)
    const changes = roleChanges(info.roles, draft)
    return (
        <section aria-labelledby="saya-roles-title">
            <h3 id="saya-roles-title" className="saya-section-title">
                Roles
            </h3>
            <table className="saya-change-table" aria-label="Roles">
                <thead>
                    <tr>
                        <th scope="col">Role</th>
                        <th scope="col">Uses</th>
                        <th scope="col">Set by</th>
                    </tr>
                </thead>
                <tbody>
                    {ROLES.map(({ role, label, hint }) => {
                        const binding = info.roles[role]
                        const locked = binding !== undefined && !binding.editable
                        return (
                            <tr key={role}>
                                <th scope="row" title={hint}>
                                    {label}
                                </th>
                                <td>
                                    {locked ? (
                                        binding.profile
                                    ) : (
                                        <select
                                            className="saya-input"
                                            aria-label={`${label} profile`}
                                            value={draft[role]}
                                            onChange={event =>
                                                setDraft({ ...draft, [role]: event.target.value })
                                            }
                                        >
                                            <option value="">Main model</option>
                                            {usable.map(p => (
                                                <option key={p.name} value={p.name}>
                                                    {p.name}
                                                </option>
                                            ))}
                                        </select>
                                    )}
                                </td>
                                <td>
                                    {binding && <span className="saya-badge">{binding.layer}</span>}
                                </td>
                            </tr>
                        )
                    })}
                </tbody>
            </table>
            <div className="saya-field-actions">
                <button
                    type="button"
                    className="saya-btn"
                    data-variant="primary"
                    disabled={Object.keys(changes).length === 0}
                    onClick={() => onSave(changes)}
                >
                    Save roles
                </button>
            </div>
        </section>
    )
}
