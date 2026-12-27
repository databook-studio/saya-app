import { Ellipsis, Boxes } from 'lucide-react'
import type { ModelProfile } from '@saya/acp-client'
import { Menu } from '../primitives/Menu'
import { EmptyState, Group, StatusText } from '../settings/kit'
import { providerName } from '../utils/provider-name'
import { layerWords } from './layer-words'

type Props = {
    profiles: readonly ModelProfile[]
    onNew(): void
    onEdit(profile: ModelProfile): void
    onRemove(profile: ModelProfile): void
}

/** The models saved under a name: what each is, whether it works, and who declared it. */
export function SavedModels({ profiles, onNew, onEdit, onRemove }: Props) {
    return (
        <Group title="Saved models" card={false}>
            {profiles.length === 0 ? (
                <EmptyState icon={Boxes} title="No saved models yet.">
                    Save a model under a name to give it a job or to pick it in a chat.
                </EmptyState>
            ) : (
                <ul className="saya-settings-rows" aria-label="Saved models">
                    {profiles.map(p => {
                        const layer = layerWords(p.layer)
                        return (
                            <li key={p.name} className="saya-settings-row">
                                <div className="saya-settings-row-main">
                                    <span className="saya-label">{p.name}</span>
                                    <span className="saya-help">{`${providerName(p.provider)} · ${p.model}`}</span>
                                    {p.description && (
                                        <span className="saya-help">{p.description}</span>
                                    )}
                                    <span className="saya-actions">
                                        <StatusText tone={p.usable ? 'ok' : 'warning'}>
                                            {p.usable ? 'Ready' : 'Cannot be used'}
                                        </StatusText>
                                        {layer && <span className="saya-help">{layer}</span>}
                                    </span>
                                    {p.problem && (
                                        <span className="saya-help" role="note">
                                            {p.problem}
                                        </span>
                                    )}
                                </div>
                                {p.editable && (
                                    <Menu
                                        align="end"
                                        trigger={
                                            <button
                                                type="button"
                                                className="saya-icon-btn"
                                                data-return={p.name}
                                                aria-label={`Actions for ${p.name}`}
                                            >
                                                <Ellipsis size={18} aria-hidden="true" />
                                            </button>
                                        }
                                        items={[
                                            {
                                                label: 'Edit',
                                                takesFocus: true,
                                                onSelect: () => onEdit(p),
                                            },
                                            { label: 'Remove', onSelect: () => onRemove(p) },
                                        ]}
                                    />
                                )}
                            </li>
                        )
                    })}
                </ul>
            )}
            <div className="saya-actions">
                <button
                    type="button"
                    className="saya-btn"
                    data-variant="primary"
                    data-return="add"
                    onClick={onNew}
                >
                    Add a saved model
                </button>
            </div>
        </Group>
    )
}
