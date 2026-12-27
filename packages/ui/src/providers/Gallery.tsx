import { useId, useState, type ReactNode } from 'react'
import type { ProviderPreset } from '@saya/acp-client'
import { badgeOf, matching, needOf, SHELVES, shelved } from './model'

export type GalleryProps = {
    providers: readonly ProviderPreset[]
    activeId: string | undefined
    onSelect(provider: ProviderPreset): void
    /** The detected local runtimes, drawn first under "On this computer". */
    renderLocal?(query: string): ReactNode
    /** Providers already listed among the detected runtimes. */
    found?: readonly string[]
}

function Tile({
    provider,
    activeId,
    onSelect,
}: {
    provider: ProviderPreset
    activeId: string | undefined
    onSelect(provider: ProviderPreset): void
}) {
    const badge = badgeOf(provider, activeId)
    return (
        <li>
            <button
                type="button"
                className="saya-provider-tile"
                data-return={provider.id}
                onClick={() => onSelect(provider)}
            >
                <span className="saya-provider-name">{provider.name}</span>
                <span className="saya-help">{needOf(provider)}</span>
                {badge && badge.tone !== 'neutral' && (
                    <span className="saya-badge" data-tone={badge.tone}>
                        {badge.label}
                    </span>
                )}
            </button>
        </li>
    )
}

/** Every provider the engine knows, in three shelves, with a search box. */
export function Gallery(props: GalleryProps) {
    const { providers, activeId, onSelect, renderLocal, found: detected = [] } = props
    const [query, setQuery] = useState('')
    const prefix = useId()
    const found = matching(providers, query).filter(
        p => !(p.kind === 'local' && detected.includes(p.id))
    )
    return (
        <div className="saya-provider-gallery">
            <input
                type="search"
                className="saya-input"
                aria-label="Search providers"
                placeholder="Search providers"
                value={query}
                spellCheck={false}
                onChange={event => setQuery(event.target.value)}
            />
            {found.length === 0 && !renderLocal && (
                <p className="saya-help">No provider matches “{query.trim()}”.</p>
            )}
            {SHELVES.map(({ id, title }) => {
                const tiles = shelved(found, id)
                const local = id === 'local' && renderLocal !== undefined
                if (tiles.length === 0 && !local) return null
                return (
                    <section key={id} aria-labelledby={`${prefix}-${id}`} className="saya-group">
                        <h3 id={`${prefix}-${id}`} className="saya-heading">
                            {title}
                        </h3>
                        {local && renderLocal(query)}
                        {tiles.length > 0 && (
                            <ul className="saya-provider-grid">
                                {tiles.map(p => (
                                    <Tile
                                        key={p.id}
                                        provider={p}
                                        activeId={activeId}
                                        onSelect={onSelect}
                                    />
                                ))}
                            </ul>
                        )}
                    </section>
                )
            })}
        </div>
    )
}
