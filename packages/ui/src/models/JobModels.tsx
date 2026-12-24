import { useState } from 'react'
import type { PhaseRole, ProfilesInfo, RoleChanges } from '@saya/acp-client'
import { Group, Row, SelectRow } from '../settings/kit'
import { layerWords } from './layer-words'
import { roleChanges } from './profile-model'

const JOBS: readonly { role: PhaseRole; label: string; hint: string }[] = [
    { role: 'plan', label: 'Planning', hint: 'While a chat is planning.' },
    { role: 'build', label: 'Doing the work', hint: 'Everything outside planning.' },
    { role: 'side', label: 'Small jobs', hint: 'Titles and summaries.' },
]

type Props = {
    info: ProfilesInfo
    /** Called with only what changed; `null` removes a choice. */
    onSave(changes: RoleChanges): void
}

/** Which saved model each job uses. "Same as default" is no choice at all. */
export function JobModels({ info, onSave }: Props) {
    const [draft, setDraft] = useState<Record<PhaseRole, string>>(() => ({
        plan: info.roles.plan?.profile ?? '',
        build: info.roles.build?.profile ?? '',
        side: info.roles.side?.profile ?? '',
    }))
    const usable = info.profiles.filter(p => p.usable)
    const changes = roleChanges(info.roles, draft)
    return (
        <>
            <Group title="Jobs">
                {JOBS.map(({ role, label, hint }) => {
                    const binding = info.roles[role]
                    const layer = binding && layerWords(binding.layer)
                    const help = layer ? `${hint} ${layer}.` : hint
                    if (binding && !binding.editable)
                        return (
                            <Row key={role} label={label} help={help}>
                                <span className="saya-help">{binding.profile}</span>
                            </Row>
                        )
                    return (
                        <SelectRow
                            key={role}
                            label={label}
                            help={help}
                            value={draft[role]}
                            onChange={value => setDraft({ ...draft, [role]: value })}
                        >
                            <option value="">Same as default</option>
                            {usable.map(p => (
                                <option key={p.name} value={p.name}>
                                    {p.name}
                                </option>
                            ))}
                        </SelectRow>
                    )
                })}
            </Group>
            <div className="saya-actions">
                <button
                    type="button"
                    className="saya-btn"
                    disabled={Object.keys(changes).length === 0}
                    onClick={() => onSave(changes)}
                >
                    Save jobs
                </button>
            </div>
        </>
    )
}
