import { useState } from 'react'
import type { ModelFacts, ProviderPreset, SetupModels } from '@saya/acp-client'
import { factBadges, sourceLine } from './model'
import type { Loaded } from '../panel/useLoad'

const SHOWN = 50

type Props = {
    provider: ProviderPreset
    model: string
    onModel(model: string): void
    /** v2 engines only: the provider's list. `undefined`: the engine offers none. */
    models: (Loaded<SetupModels | undefined> & { refresh: () => void }) | undefined
}

function Row({
    m,
    selected,
    recommended,
    onPick,
}: {
    m: ModelFacts
    selected: boolean
    recommended: boolean
    onPick(): void
}) {
    return (
        <li>
            <button
                type="button"
                className="saya-provider-row"
                aria-pressed={selected}
                onClick={onPick}
            >
                <span className="saya-provider-name saya-mono">{m.id}</span>
                {recommended && (
                    <span className="saya-badge" data-tone="info">
                        Recommended
                    </span>
                )}
                {factBadges(m).map(fact => (
                    <span key={fact} className="saya-badge">
                        {fact === 'Vision' ? 'Reads images' : fact}
                    </span>
                ))}
            </button>
        </li>
    )
}

/** The model: the provider's list when the engine has one, and always a field for its id. */
export function ModelPicker({ provider, model, onModel, models }: Props) {
    const [search, setSearch] = useState('')
    const data = models?.state === 'ready' ? models.data : undefined
    const q = search.trim().toLowerCase()
    const usual = provider.defaultModel
    // What cannot chat is not offered; one already chosen stays, marked. The usual one is first.
    const rows = (data?.models ?? [])
        .filter(
            m =>
                (m.chat !== false || m.id === model) && (q === '' || m.id.toLowerCase().includes(q))
        )
        .sort((a, b) => Number(b.id === usual) - Number(a.id === usual))
    const suggestions = models ? undefined : provider.models
    return (
        <div className="saya-model-picker">
            {models?.state === 'loading' && <p role="status">Loading models…</p>}
            {models?.state === 'error' && (
                <p className="saya-help">
                    The model list is not available. Type the model id instead.
                </p>
            )}
            {models && data && (
                <>
                    {data.models.length > 0 && (
                        <input
                            type="search"
                            className="saya-input"
                            aria-label="Search models"
                            placeholder="Search models"
                            value={search}
                            spellCheck={false}
                            onChange={event => setSearch(event.target.value)}
                        />
                    )}
                    <ul className="saya-provider-list saya-model-list" aria-label="Models">
                        {rows.slice(0, SHOWN).map(m => (
                            <Row
                                key={m.id}
                                m={m}
                                selected={m.id === model}
                                recommended={m.id === usual}
                                onPick={() => onModel(m.id)}
                            />
                        ))}
                    </ul>
                    {rows.length > SHOWN && (
                        <p className="saya-help">
                            {rows.length - SHOWN} more. Search to narrow the list.
                        </p>
                    )}
                    <div className="saya-actions">
                        <span className="saya-help">{sourceLine(data)}</span>
                        <button
                            type="button"
                            className="saya-btn"
                            data-variant="ghost"
                            onClick={models.refresh}
                        >
                            Refresh
                        </button>
                    </div>
                    {data.message && <p className="saya-help">{data.message}</p>}
                </>
            )}
            <div className="saya-setup-field">
                <label htmlFor="saya-setup-model">Model</label>
                <input
                    id="saya-setup-model"
                    className="saya-input"
                    list={suggestions ? 'saya-setup-models' : undefined}
                    value={model}
                    spellCheck={false}
                    onChange={event => onModel(event.target.value)}
                />
                {suggestions && (
                    <datalist id="saya-setup-models">
                        {suggestions.map(m => (
                            <option key={m} value={m} />
                        ))}
                    </datalist>
                )}
            </div>
        </div>
    )
}
