import { Check } from 'lucide-react'
import { useState } from 'react'
import type { ModelFacts, ProviderPreset, SetupModels } from '@saya/acp-client'
import { Disclosure } from '../settings/kit'
import { factLine, sourceLine } from './model'
import type { Loaded } from '../panel/useLoad'

const SHOWN = 50

type Props = {
    provider: ProviderPreset
    model: string
    onModel(model: string): void
    /** v2 engines only: the provider's list. `undefined`: the engine offers none. */
    models: (Loaded<SetupModels | undefined> & { refresh: () => void; held?: boolean }) | undefined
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
    const facts = factLine(m)
    return (
        <li>
            <button
                type="button"
                className="saya-provider-row saya-model-row"
                aria-pressed={selected}
                onClick={onPick}
            >
                <span className="saya-model-head">
                    <span className="saya-provider-name saya-mono">{m.id}</span>
                    {recommended && (
                        <span className="saya-badge" data-tone="info">
                            Recommended
                        </span>
                    )}
                    {selected && <Check size={16} aria-hidden="true" />}
                </span>
                {facts && <span className="saya-help">{facts}</span>}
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
    // A long list is cut, never the chosen one.
    const shown = rows.slice(0, SHOWN)
    const chosen = rows.find(m => m.id === model)
    if (chosen && !shown.includes(chosen)) shown.push(chosen)
    const suggestions = models ? undefined : provider.models
    const hasList = data !== undefined && data.models.length > 0
    // The field stays where it was when it was first used. The list can arrive, go and come back
    // while someone types, and moving the field would put a new one in place of theirs.
    const [held, setHeld] = useState<boolean>()
    const tucked = held ?? hasList
    const listed = data?.models.some(m => m.id === model)
    const field = (
        <div className="saya-setup-field">
            <label htmlFor="saya-setup-model">Model</label>
            <input
                id="saya-setup-model"
                className="saya-input"
                list={suggestions ? 'saya-setup-models' : undefined}
                value={model}
                spellCheck={false}
                onFocus={() => setHeld(was => was ?? tucked)}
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
    )
    return (
        <div className="saya-model-picker">
            {models?.state === 'loading' && (
                <p role="status">
                    {models.held
                        ? 'The models are listed when the address is finished: press Tab or click outside it.'
                        : 'Loading models…'}
                </p>
            )}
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
                        {shown.map(m => (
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
                        {data.models.length > 0 && (
                            <span className="saya-help">{sourceLine(data)}</span>
                        )}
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
            {hasList && model.trim() !== '' && !listed && (
                <p className="saya-help" role="status">
                    “{model.trim()}” is not in this list. You can go on if you know the server has
                    it.
                </p>
            )}
            {tucked ? (
                <Disclosure label="Use a model that is not listed" open={!listed && model !== ''}>
                    {field}
                </Disclosure>
            ) : (
                field
            )}
        </div>
    )
}
